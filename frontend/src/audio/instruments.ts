// Bass and drum voices: sampled (Tone.Sampler) with synthesized fallbacks.
import * as Tone from 'tone'
import {
  BASS_TAKES,
  DRUM_NOTES,
  DRUM_TAKES,
  SAMPLE_BASE_URL,
  bassSampleUrls,
  drumSampleUrls,
  type DrumSample,
  type SampleFormat,
} from './samples'
import type { Drum } from './schedule'

export type InstrumentKind = 'samples' | 'synth'

export interface BassVoice {
  readonly kind: InstrumentKind
  play(note: string, duration: Tone.Unit.Time, time: number, velocity: number): void
  dispose(): void
}

export interface DrumKit {
  readonly kind: InstrumentKind
  /** `skip` marks the ride's swung "da" note (played softer / with its own sample). */
  hit(drum: Drum, time: number, velocity: number, skip?: boolean): void
  dispose(): void
}

export const LOAD_TIMEOUT_MS = 15_000
/** Release for each walking-bass note, so notes end cleanly. */
export const BASS_RELEASE = 0.08
/** Fade applied to a ringing ride when the next ride stroke starts. */
export const RIDE_CHOKE_RELEASE = 1.0
/**
 * Room reverb, the same on the bass and drum channels so they sound like one
 * room (see docs/instrument-samples.md). These Tone.Reverb settings match the
 * reverb in the approved preview.
 */
export const ROOM_REVERB = { decay: 2.4, preDelay: 0.02, wet: 0.3 } as const

/** Create a Tone.Sampler and resolve once all its files have loaded. */
export function loadSampler(
  urls: Record<string, string>,
  options: { release?: number; timeoutMs?: number } = {},
): Promise<Tone.Sampler> {
  const timeoutMs = options.timeoutMs ?? LOAD_TIMEOUT_MS
  return new Promise((resolve, reject) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout>
    const sampler = new Tone.Sampler({
      urls,
      baseUrl: SAMPLE_BASE_URL,
      release: options.release ?? 1,
      onload: () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(sampler)
      },
      onerror: (err: Error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        sampler.dispose()
        reject(err)
      },
    })
    timer = setTimeout(() => {
      if (settled) return
      settled = true
      sampler.dispose()
      reject(new Error(`Timed out loading samples after ${timeoutMs / 1000} s`))
    }, timeoutMs)
  })
}

/**
 * The sampled bass: one sampler for each recorded take, used in turn. If any
 * fails to load, they are all disposed and the promise rejects.
 */
export async function loadSampledBass(
  output: Tone.InputNode,
  format: SampleFormat,
  timeoutMs?: number,
): Promise<BassVoice> {
  const results = await Promise.allSettled(
    BASS_TAKES.map((take) => loadSampler(bassSampleUrls(format, take), { release: BASS_RELEASE, timeoutMs })),
  )
  const takes = results.filter((r) => r.status === 'fulfilled').map((r) => r.value)
  const failed = results.find((r) => r.status === 'rejected')
  if (failed) {
    for (const take of takes) take.dispose()
    throw failed.reason
  }
  for (const take of takes) take.connect(output)
  let next = 0
  return {
    kind: 'samples',
    play: (note, duration, time, velocity) => {
      takes[next].triggerAttackRelease(note, duration, time, velocity)
      next = (next + 1) % takes.length
    },
    dispose: () => {
      for (const take of takes) take.dispose()
    },
  }
}

/**
 * Picks takes at random, but never the same one twice in a row. Playing them in
 * turn would repeat every bar: four takes, four ride strokes.
 */
export function takePicker(count: number, random: () => number = Math.random): () => number {
  let last: number | null = null
  return () => {
    const choices = last === null ? count : count - 1
    let pick = Math.floor(random() * choices)
    if (last !== null && pick >= last) pick++
    last = pick
    return pick
  }
}

/**
 * The sampled drums: one sampler for each recorded take of the kit. If any
 * fails to load, they are all disposed and the promise rejects.
 */
export async function loadSampledDrums(
  output: Tone.InputNode,
  format: SampleFormat,
  timeoutMs?: number,
  random?: () => number,
): Promise<DrumKit> {
  const results = await Promise.allSettled(
    DRUM_TAKES.map((take) => loadSampler(drumSampleUrls(format, take), { release: RIDE_CHOKE_RELEASE, timeoutMs })),
  )
  const takes = results.filter((r) => r.status === 'fulfilled').map((r) => r.value)
  const failed = results.find((r) => r.status === 'rejected')
  if (failed) {
    for (const take of takes) take.dispose()
    throw failed.reason
  }
  for (const take of takes) take.connect(output)
  const picker = () => takePicker(takes.length, random)
  const nextTake: Record<DrumSample, () => number> = {
    ride: picker(),
    rideSkip: picker(),
    hat: picker(),
    kick: picker(),
    kickAccent: picker(),
    snare: picker(),
    highTom: picker(),
    lowTom: picker(),
    crash: picker(),
  }
  const rideNotes = [DRUM_NOTES.ride, DRUM_NOTES.rideSkip]
  return {
    kind: 'samples',
    hit: (drum, time, velocity, skip = false) => {
      if (drum === 'ride') {
        // A real ride is one cymbal: a new stroke damps the previous ring, in
        // whichever take, instead of stacking 8-second tails into a wash.
        for (const take of takes) take.triggerRelease(rideNotes, time)
      }
      const sample: DrumSample = drum === 'ride' && skip ? 'rideSkip' : drum
      takes[nextTake[sample]()].triggerAttack(DRUM_NOTES[sample], time, velocity)
    },
    dispose: () => {
      for (const take of takes) take.dispose()
    },
  }
}

export function createSynthBass(output: Tone.InputNode): BassVoice {
  const bass = new Tone.MonoSynth({
    oscillator: { type: 'triangle' },
    filter: { type: 'lowpass', Q: 1, rolloff: -24 },
    envelope: { attack: 0.005, decay: 0.35, sustain: 0.35, release: 0.12 },
    filterEnvelope: { attack: 0.005, decay: 0.2, sustain: 0.3, release: 0.2, baseFrequency: 180, octaves: 2.2 },
  }).connect(output)
  return {
    kind: 'synth',
    play: (note, duration, time, velocity) => bass.triggerAttackRelease(note, duration, time, velocity),
    dispose: () => bass.dispose(),
  }
}

export function createSynthDrums(output: Tone.InputNode): DrumKit {
  const ride = new Tone.MetalSynth({
    envelope: { attack: 0.001, decay: 0.6, release: 0.2 },
    harmonicity: 5.1,
    modulationIndex: 20,
    resonance: 5000,
    octaves: 1.2,
  }).connect(output)
  ride.frequency.value = 330
  ride.volume.value = -22

  const hatFilter = new Tone.Filter(7000, 'highpass').connect(output)
  const hat = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.001, decay: 0.04, sustain: 0 },
  }).connect(hatFilter)
  hat.volume.value = -18

  const kick = new Tone.MembraneSynth({
    pitchDecay: 0.03,
    octaves: 4,
    envelope: { attack: 0.001, decay: 0.25, sustain: 0 },
  }).connect(output)
  kick.volume.value = -23 // low, because drumPattern's kick velocity is set for the soft samples

  // The flourishes' drums, louder than the groove's.
  const kickAccent = new Tone.MembraneSynth({
    pitchDecay: 0.03,
    octaves: 4,
    envelope: { attack: 0.001, decay: 0.35, sustain: 0 },
  }).connect(output)
  kickAccent.volume.value = -14

  const toms = new Tone.MembraneSynth({
    pitchDecay: 0.04,
    octaves: 1.5,
    envelope: { attack: 0.001, decay: 0.3, sustain: 0 },
  }).connect(output)
  toms.volume.value = -16

  const snareFilter = new Tone.Filter(1800, 'bandpass').connect(output)
  const snare = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.001, decay: 0.14, sustain: 0 },
  }).connect(snareFilter)
  snare.volume.value = -14

  const crashFilter = new Tone.Filter(4000, 'highpass').connect(output)
  const crash = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.001, decay: 2.5, sustain: 0 },
  }).connect(crashFilter)
  crash.volume.value = -20

  const play: Record<Drum, (time: number, velocity: number) => void> = {
    ride: (time, velocity) => ride.triggerAttackRelease(330, '8n', time, velocity),
    hat: (time, velocity) => hat.triggerAttackRelease('32n', time, velocity),
    kick: (time, velocity) => kick.triggerAttackRelease('C1', '8n', time, velocity),
    kickAccent: (time, velocity) => kickAccent.triggerAttackRelease('C1', '8n', time, velocity),
    snare: (time, velocity) => snare.triggerAttackRelease('16n', time, velocity),
    highTom: (time, velocity) => toms.triggerAttackRelease('A2', '8n', time, velocity),
    lowTom: (time, velocity) => toms.triggerAttackRelease('D2', '8n', time, velocity),
    crash: (time, velocity) => crash.triggerAttackRelease(2.5, time, velocity),
  }
  const nodes = [ride, hat, hatFilter, kick, kickAccent, toms, snare, snareFilter, crash, crashFilter]

  return {
    kind: 'synth',
    hit: (drum, time, velocity) => play[drum](time, velocity),
    dispose: () => {
      for (const node of nodes) node.dispose()
    },
  }
}
