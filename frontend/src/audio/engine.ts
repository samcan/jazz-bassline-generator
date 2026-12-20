// Tone.js playback: sampled (or synthesized fallback) walking bass + swing drums.
import * as Tone from 'tone'
import { fetchBassline, type Bassline, type BasslineRequest, type ChartChord } from '../api'
import {
  COUNT_IN_BARS,
  countInPattern,
  drumPattern,
  endTime,
  loopBatch,
  prefetchTime,
  scheduleNotes,
  transportTime,
  type DrumHit,
  type ScheduledNote,
} from './schedule'
import {
  ROOM_REVERB,
  createSynthBass,
  createSynthDrums,
  loadSampledBass,
  loadSampledDrums,
  type BassVoice,
  type DrumKit,
  type InstrumentKind,
} from './instruments'
import { chooseFormat } from './format'
import type { SampleFormat } from './samples'

export interface PlayOptions {
  presetId: string
  /** The chords of a custom tune, played instead of the preset. */
  bars?: ChartChord[][]
  key: string
  tempo: number
  choruses: number
  loop: boolean
  /** Sends the first request for notes, e.g. to wait for a sleeping server. Later choruses are fetched directly. */
  sendFirst?: <T>(request: () => Promise<T>) => Promise<T>
  /** Called when a fixed number of choruses finishes on its own. */
  onEnd?: () => void
  /** Called if fetching a later chorus fails in loop mode. */
  onError?: (err: unknown) => void
  /** Called in time with the audio for every beat played (null when stopped). */
  onPosition?: (pos: Position | null) => void
}

export interface Position {
  bar: number
  beat: number
}

export type Part = 'bass' | 'drums'
export type Fetcher = (req: BasslineRequest) => Promise<Bassline>

/** Which voice each instrument ended up with after preloading. */
export interface SoundStatus {
  bass: InstrumentKind
  drums: InstrumentKind
  /** The sample format loaded: MP3, or Ogg Vorbis if this browser decodes MP3 late. */
  format: SampleFormat
  /** Why Ogg Vorbis was used instead of MP3, if it was. */
  formatReason?: string
  errors: string[]
}

const SWING = 0.6

interface Nodes {
  bassVolume: Tone.Volume
  drumVolume: Tone.Volume
  bassReverb: Tone.Reverb
  drumReverb: Tone.Reverb
  bass: BassVoice
  drums: DrumKit
}

const describeError = (err: unknown) => (err instanceof Error ? err.message : String(err))

export class AudioEngine {
  private nodes: Nodes | null = null
  private loading: Promise<SoundStatus> | null = null
  private parts: Tone.Part[] = []
  private chorusParts = new Map<number, Tone.Part>()
  private token = 0
  private tempo = 120
  private volumes: Record<Part, number> = { bass: 0.8, drums: 0.6 }
  private muted: Record<Part, boolean> = { bass: false, drums: false }
  private readonly fetcher: Fetcher
  private onPosition: ((pos: Position | null) => void) | undefined

  playing = false

  constructor(fetcher: Fetcher = fetchBassline) {
    this.fetcher = fetcher
  }

  /**
   * Load the sampled instruments once (cached). An instrument whose samples
   * fail to load falls back to its synth; the result says which was used.
   */
  preload(): Promise<SoundStatus> {
    this.loading ??= this.load()
    return this.loading
  }

  private async load(): Promise<SoundStatus> {
    const bassVolume = new Tone.Volume().toDestination()
    const drumVolume = new Tone.Volume().toDestination()
    // Each instrument (sampled or synth) -> room reverb -> its volume.
    const bassReverb = new Tone.Reverb(ROOM_REVERB).connect(bassVolume)
    const drumReverb = new Tone.Reverb(ROOM_REVERB).connect(drumVolume)
    const { format, reason } = await chooseFormat()
    const [bassResult, drumResult] = await Promise.allSettled([
      loadSampledBass(bassReverb, format),
      loadSampledDrums(drumReverb, format),
    ])
    const errors: string[] = []
    let bass: BassVoice
    if (bassResult.status === 'fulfilled') bass = bassResult.value
    else {
      errors.push(`Bass samples: ${describeError(bassResult.reason)}`)
      bass = createSynthBass(bassReverb)
    }
    let drums: DrumKit
    if (drumResult.status === 'fulfilled') drums = drumResult.value
    else {
      errors.push(`Drum samples: ${describeError(drumResult.reason)}`)
      drums = createSynthDrums(drumReverb)
    }
    this.nodes = { bassVolume, drumVolume, bassReverb, drumReverb, bass, drums }
    this.applyMix()
    return { bass: bass.kind, drums: drums.kind, format, ...(reason && { formatReason: reason }), errors }
  }

  private applyMix() {
    if (!this.nodes) return
    const { bassVolume, drumVolume } = this.nodes
    bassVolume.volume.value = Tone.gainToDb(Math.max(this.volumes.bass, 0.0001))
    drumVolume.volume.value = Tone.gainToDb(Math.max(this.volumes.drums, 0.0001))
    bassVolume.mute = this.muted.bass
    drumVolume.mute = this.muted.drums
  }

  private triggerDrum(time: number, hit: DrumHit) {
    this.nodes!.drums.hit(hit.drum, time, hit.velocity, hit.skip)
  }

  private scheduleChorus(bassline: Bassline, chorusOffset: number) {
    const events = scheduleNotes(bassline.notes, bassline.form_bars, chorusOffset)
    const token = this.token
    const part = new Tone.Part<ScheduledNote>((time, ev) => {
      this.nodes!.bass.play(ev.note, ev.duration, time, ev.velocity)
      // Update the chart when this beat is actually heard, not when it's scheduled.
      Tone.getDraw().schedule(() => {
        if (token === this.token) this.onPosition?.({ bar: ev.bar, beat: ev.beat })
      }, time)
    }, events)
    part.start(0)
    this.parts.push(part)
    this.chorusParts.set(chorusOffset, part)
  }

  /**
   * In loop mode, fetch the choruses after batch `index` while it plays. A
   * batch is one chorus, or several if the tune is very short.
   */
  private schedulePrefetch(index: number, opts: PlayOptions, formBars: number, token: number) {
    const batch = loopBatch(formBars)
    Tone.getTransport().scheduleOnce(
      () => {
        if (token !== this.token) return
        // Free the batch before the one now playing.
        const old = this.chorusParts.get((index - 1) * batch)
        if (old) {
          old.dispose()
          this.chorusParts.delete((index - 1) * batch)
          this.parts = this.parts.filter((p) => p !== old)
        }
        this.fetcher({ presetId: opts.presetId, bars: opts.bars, key: opts.key, choruses: batch })
          .then((next) => {
            if (token !== this.token) return
            this.scheduleChorus(next, (index + 1) * batch)
            this.schedulePrefetch(index + 1, opts, formBars, token)
          })
          .catch((err) => {
            if (token === this.token) opts.onError?.(err)
          })
      },
      prefetchTime(index, formBars * batch),
    )
  }

  async play(opts: PlayOptions): Promise<void> {
    this.stop()
    const token = ++this.token
    this.onPosition = opts.onPosition
    await Tone.start()
    this.tempo = opts.tempo

    const fetchFirst = () =>
      this.fetcher({
        presetId: opts.presetId,
        bars: opts.bars,
        key: opts.key,
        // The built-in tunes are long enough to fetch one chorus at a time.
        choruses: !opts.loop ? opts.choruses : opts.bars ? loopBatch(opts.bars.length) : 1,
        // A loop has no end: every chorus leads back to the top.
        ending: !opts.loop,
      })
    const [first] = await Promise.all([opts.sendFirst ? opts.sendFirst(fetchFirst) : fetchFirst(), this.preload()])
    if (token !== this.token) return // stopped while fetching or loading

    const transport = Tone.getTransport()
    transport.bpm.value = opts.tempo
    transport.swing = SWING
    transport.swingSubdivision = '8n'
    transport.position = 0
    const formBars = first.form_bars

    const countIn = new Tone.Part<DrumHit>((time, hit) => this.triggerDrum(time, hit), countInPattern())
    countIn.start(0)
    this.parts.push(countIn)

    const drums = new Tone.Part<DrumHit>((time, hit) => this.triggerDrum(time, hit), drumPattern())
    drums.loop = true
    drums.loopEnd = '1m'
    drums.start(transportTime(COUNT_IN_BARS, 0))
    this.parts.push(drums)

    this.scheduleChorus(first, 0)

    if (opts.loop) {
      this.schedulePrefetch(0, opts, formBars, token)
    } else {
      const end = endTime(opts.choruses, formBars)
      drums.stop(end)
      transport.scheduleOnce(() => {
        if (token !== this.token) return
        this.stop()
        opts.onEnd?.()
      }, end)
    }

    transport.start('+0.1')
    this.playing = true
  }

  stop() {
    this.token++
    const transport = Tone.getTransport()
    transport.stop()
    transport.cancel()
    Tone.getDraw().cancel()
    this.onPosition?.(null)
    for (const part of this.parts) part.dispose()
    this.parts = []
    this.chorusParts.clear()
    this.playing = false
  }

  setTempo(bpm: number) {
    this.tempo = bpm
    Tone.getTransport().bpm.value = bpm
  }

  getTempo() {
    return this.tempo
  }

  /** Linear volume 0-1. */
  setVolume(part: Part, value: number) {
    this.volumes[part] = Math.min(1, Math.max(0, value))
    this.applyMix()
  }

  setMute(part: Part, muted: boolean) {
    this.muted[part] = muted
    this.applyMix()
  }
}
