// Tone.js playback: sampled (or synthesized fallback) walking bass + swing drums.
import * as Tone from 'tone'
import { fetchBassline, type Bassline, type BasslineRequest, type ChartChord } from '../api'
import {
  CHORUS_FILLS,
  ENDINGS,
  GROOVE,
  MIN_FILL_BARS,
  countInPattern,
  endTime,
  loopBatch,
  prefetchTime,
  scheduleDrums,
  scheduleNotes,
  type DrumHit,
  type ScheduledNote,
} from './schedule'
import {
  ROOM_REVERB,
  createSynthBass,
  createSynthDrums,
  loadSampledBass,
  loadSampledDrums,
  takePicker,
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
  /** Never the same fill, or ending, twice in a row. */
  private readonly nextFill: () => number
  private readonly nextEnding: () => number
  private onPosition: ((pos: Position | null) => void) | undefined

  playing = false

  constructor(fetcher: Fetcher = fetchBassline, random: () => number = Math.random) {
    this.fetcher = fetcher
    this.nextFill = takePicker(CHORUS_FILLS.length, random)
    this.nextEnding = takePicker(ENDINGS.length, random)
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

  /** Schedule `count` choruses of drums, each ending with a fill, or with an ending if it's chorus `final`. */
  private addDrums(first: number, count: number, formBars: number, final?: number): Tone.Part {
    const hits = Array.from({ length: count }, (_, i) => {
      const chorus = first + i
      const lastBar =
        chorus === final
          ? ENDINGS[this.nextEnding()]
          : formBars < MIN_FILL_BARS
            ? GROOVE
            : CHORUS_FILLS[this.nextFill()]
      return scheduleDrums(lastBar, formBars, chorus)
    }).flat()
    const part = new Tone.Part<DrumHit>((time, hit) => this.triggerDrum(time, hit), hits)
    part.start(0)
    this.parts.push(part)
    return part
  }

  private removePart(part: Tone.Part) {
    part.dispose()
    this.parts = this.parts.filter((p) => p !== part)
  }

  /**
   * In loop mode, halfway through each batch of choruses, schedule the drums of
   * the next one. This doesn't wait for the notes, so the drums carry on if
   * the server is slow.
   */
  private loopDrums(formBars: number, token: number) {
    const batch = loopBatch(formBars)
    let next = batch
    let before: Tone.Part | null = null
    let playing = this.addDrums(0, batch, formBars)
    Tone.getTransport().scheduleRepeat(
      () => {
        if (token !== this.token) return
        if (before) this.removePart(before)
        before = playing
        playing = this.addDrums(next, batch, formBars)
        next += batch
      },
      `${formBars * batch}m`,
      prefetchTime(0, formBars * batch),
    )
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
          this.removePart(old)
          this.chorusParts.delete((index - 1) * batch)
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
    transport.position = 0
    const formBars = first.form_bars

    const countIn = new Tone.Part<DrumHit>((time, hit) => this.triggerDrum(time, hit), countInPattern())
    countIn.start(0)
    this.parts.push(countIn)

    if (opts.loop) this.loopDrums(formBars, token)
    else this.addDrums(0, opts.choruses, formBars, opts.choruses - 1)

    this.scheduleChorus(first, 0)

    if (opts.loop) {
      this.schedulePrefetch(0, opts, formBars, token)
    } else {
      // The final crash rings on past the end, because stopping doesn't cut off hits already played.
      transport.scheduleOnce(
        () => {
          if (token !== this.token) return
          this.stop()
          opts.onEnd?.()
        },
        endTime(opts.choruses, formBars),
      )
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
