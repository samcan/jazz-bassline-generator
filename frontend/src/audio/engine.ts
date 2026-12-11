// Tone.js playback: synthesized walking bass + swing drums.
import * as Tone from 'tone'
import { fetchBassline, type Bassline, type BasslineRequest } from '../api'
import {
  COUNT_IN_BARS,
  countInPattern,
  drumPattern,
  endTime,
  prefetchTime,
  scheduleNotes,
  transportTime,
  type DrumHit,
  type ScheduledNote,
} from './schedule'

export interface PlayOptions {
  presetId: string
  key: string
  tempo: number
  choruses: number
  loop: boolean
  /** Called when a fixed number of choruses finishes on its own. */
  onEnd?: () => void
  /** Called if fetching a later chorus fails in loop mode. */
  onError?: (err: unknown) => void
}

export type Part = 'bass' | 'drums'
export type Fetcher = (req: BasslineRequest) => Promise<Bassline>

const SWING = 0.6

interface Nodes {
  bassVolume: Tone.Volume
  drumVolume: Tone.Volume
  bass: Tone.MonoSynth
  ride: Tone.MetalSynth
  hat: Tone.NoiseSynth
  kick: Tone.MembraneSynth
}

export class AudioEngine {
  private nodes: Nodes | null = null
  private parts: Tone.Part[] = []
  private chorusParts = new Map<number, Tone.Part>()
  private token = 0
  private tempo = 120
  private volumes: Record<Part, number> = { bass: 0.8, drums: 0.6 }
  private muted: Record<Part, boolean> = { bass: false, drums: false }
  private readonly fetcher: Fetcher

  playing = false

  constructor(fetcher: Fetcher = fetchBassline) {
    this.fetcher = fetcher
  }

  private init(): Nodes {
    if (this.nodes) return this.nodes
    const bassVolume = new Tone.Volume().toDestination()
    const drumVolume = new Tone.Volume().toDestination()

    const bass = new Tone.MonoSynth({
      oscillator: { type: 'triangle' },
      filter: { type: 'lowpass', Q: 1, rolloff: -24 },
      envelope: { attack: 0.005, decay: 0.35, sustain: 0.35, release: 0.12 },
      filterEnvelope: { attack: 0.005, decay: 0.2, sustain: 0.3, release: 0.2, baseFrequency: 180, octaves: 2.2 },
    }).connect(bassVolume)

    const ride = new Tone.MetalSynth({
      envelope: { attack: 0.001, decay: 0.6, release: 0.2 },
      harmonicity: 5.1,
      modulationIndex: 20,
      resonance: 5000,
      octaves: 1.2,
    }).connect(drumVolume)
    ride.frequency.value = 330
    ride.volume.value = -22

    const hat = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.04, sustain: 0 },
    }).connect(new Tone.Filter(7000, 'highpass').connect(drumVolume))
    hat.volume.value = -18

    const kick = new Tone.MembraneSynth({
      pitchDecay: 0.03,
      octaves: 4,
      envelope: { attack: 0.001, decay: 0.25, sustain: 0 },
    }).connect(drumVolume)
    kick.volume.value = -14

    this.nodes = { bassVolume, drumVolume, bass, ride, hat, kick }
    this.applyMix()
    return this.nodes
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
    const n = this.nodes!
    if (hit.drum === 'ride') n.ride.triggerAttackRelease(330, '8n', time, hit.velocity)
    else if (hit.drum === 'hat') n.hat.triggerAttackRelease('32n', time, hit.velocity)
    else n.kick.triggerAttackRelease('C1', '8n', time, hit.velocity)
  }

  private scheduleChorus(bassline: Bassline, chorusOffset: number) {
    const events = scheduleNotes(bassline.notes, bassline.form_bars, chorusOffset)
    const part = new Tone.Part<ScheduledNote>((time, ev) => {
      this.nodes!.bass.triggerAttackRelease(ev.note, ev.duration, time, ev.velocity)
    }, events)
    part.start(0)
    this.parts.push(part)
    this.chorusParts.set(chorusOffset, part)
  }

  private schedulePrefetch(chorusIndex: number, opts: PlayOptions, formBars: number, token: number) {
    Tone.getTransport().scheduleOnce(
      () => {
        if (token !== this.token) return
        // Free the chorus before the one now playing.
        const old = this.chorusParts.get(chorusIndex - 1)
        if (old) {
          old.dispose()
          this.chorusParts.delete(chorusIndex - 1)
          this.parts = this.parts.filter((p) => p !== old)
        }
        this.fetcher({ presetId: opts.presetId, key: opts.key, choruses: 1 })
          .then((next) => {
            if (token !== this.token) return
            this.scheduleChorus(next, chorusIndex + 1)
            this.schedulePrefetch(chorusIndex + 1, opts, formBars, token)
          })
          .catch((err) => {
            if (token === this.token) opts.onError?.(err)
          })
      },
      prefetchTime(chorusIndex, formBars),
    )
  }

  async play(opts: PlayOptions): Promise<void> {
    this.stop()
    const token = ++this.token
    await Tone.start()
    this.init()
    this.tempo = opts.tempo

    const first = await this.fetcher({
      presetId: opts.presetId,
      key: opts.key,
      choruses: opts.loop ? 1 : opts.choruses,
    })
    if (token !== this.token) return // stopped while fetching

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
