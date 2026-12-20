// Pure timing helpers (no audio) so they can be unit tested.
import type { NoteEvent } from '../api'

export const BEATS_PER_BAR = 4
export const COUNT_IN_BARS = 1

export type Drum = 'ride' | 'hat' | 'kick' | 'kickAccent' | 'snare' | 'highTom' | 'lowTom' | 'crash'

export interface DrumHit {
  time: string // Tone.js "bars:quarters:sixteenths"
  drum: Drum
  velocity: number
  /** The ride's swung "da" skip note. */
  skip?: boolean
}

export interface ScheduledNote {
  time: string
  note: string
  duration: string
  velocity: number
  /** Position within the form, for the chart highlight. */
  bar: number
  beat: number
}

export const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export function midiToNoteName(midi: number): string {
  const octave = Math.floor(midi / 12) - 1
  return `${SHARP_NAMES[((midi % 12) + 12) % 12]}${octave}`
}

export function transportTime(bar: number, beat: number, sixteenth = 0): string {
  return `${bar}:${beat}:${sixteenth}`
}

/** First bar (absolute, on the transport) of a given chorus. */
export function chorusStartBar(chorusIndex: number, formBars: number, countInBars = COUNT_IN_BARS): number {
  return countInBars + chorusIndex * formBars
}

/**
 * Convert backend note events to scheduled notes.
 * `chorusOffset` shifts the notes when choruses are fetched one at a time (loop mode).
 */
export function scheduleNotes(
  notes: NoteEvent[],
  formBars: number,
  chorusOffset = 0,
  countInBars = COUNT_IN_BARS,
): ScheduledNote[] {
  return notes.map((n) => {
    const bar = chorusStartBar(chorusOffset + n.chorus, formBars, countInBars) + n.bar
    return {
      time: transportTime(bar, n.beat),
      note: midiToNoteName(n.midi),
      duration: `0:${n.duration_beats}:0`,
      // Slight accent on beats 1 and 3.
      velocity: n.beat % 2 === 0 ? 0.9 : 0.8,
      bar: n.bar,
      beat: n.beat,
    }
  })
}

/** A hit within a beat: `offset` is the fraction of the beat that has passed, 0 to 1. */
export interface BeatHit {
  offset: number
  drum: Drum
  velocity: number
  skip?: boolean
}

/** One bar of drums: the hits of each beat. */
export type DrumBar = readonly (readonly BeatHit[])[]

/** Where the ride's swung skip note falls within its beat. */
export const SWING_OFFSET = 0.7
/** Where the second and third notes of a triplet fall within their beat. */
const SECOND = 1 / 3
const THIRD = 2 / 3

const hit = (offset: number, drum: Drum, velocity: number): BeatHit => ({ offset, drum, velocity })
const triplet = (drum: Drum, ...velocities: [number, number, number]) => velocities.map((v, i) => hit(i / 3, drum, v))

/** Beats with a feathered kick on each of them, and the foot hi-hat on 2 and 4. */
function withFeet(hands: BeatHit[][]): BeatHit[][] {
  return hands.map((hits, beat) => [...hits, hit(0, 'kick', 0.7), ...(beat % 2 === 1 ? [hit(0, 'hat', 0.7)] : [])])
}

const RIDE: BeatHit[] = [hit(0, 'ride', 0.65)]
const RIDE_SKIP: BeatHit[] = [hit(0, 'ride', 0.75), { ...hit(SWING_OFFSET, 'ride', 0.5), skip: true }]

/** One bar of swing drums: ride "ding, ding-da, ding, ding-da", hat on 2 & 4, feathered kick. */
export const GROOVE: DrumBar = withFeet([RIDE, RIDE_SKIP, RIDE, RIDE_SKIP])

const TRIPLETS_DOWN_THE_KIT = [
  triplet('snare', 0.9, 0.6, 0.7),
  triplet('highTom', 0.85, 0.6, 0.7),
  triplet('lowTom', 0.85, 0.6, 0.7),
]

/** Fills for the last bar of a chorus, chosen by ear (docs/instrument-samples.md). */
export const CHORUS_FILLS: readonly DrumBar[] = [
  // 1: triplets down the kit
  [...TRIPLETS_DOWN_THE_KIT, [hit(0, 'snare', 0.9), hit(THIRD, 'lowTom', 0.8)]],
  // 2: swung eighths
  [
    [hit(0, 'snare', 0.85), hit(THIRD, 'snare', 0.65)],
    [hit(0, 'highTom', 0.8), hit(THIRD, 'highTom', 0.65)],
    [hit(0, 'lowTom', 0.8), hit(THIRD, 'snare', 0.8)],
    [hit(0, 'highTom', 0.75), hit(THIRD, 'lowTom', 0.85)],
  ],
  // 3: light comping over the ride
  [
    [...RIDE, hit(THIRD, 'snare', 0.7)],
    RIDE_SKIP,
    [...RIDE, hit(0, 'snare', 0.6), hit(THIRD, 'snare', 0.8)],
    [...RIDE_SKIP, hit(THIRD, 'lowTom', 0.7)],
  ],
  // 4: broken triplets
  [
    [hit(0, 'snare', 0.9), hit(THIRD, 'snare', 0.7)],
    [hit(SECOND, 'highTom', 0.75), hit(THIRD, 'highTom', 0.8)],
    [hit(0, 'snare', 0.9), hit(SECOND, 'lowTom', 0.75)],
    [hit(0, 'highTom', 0.8), hit(SECOND, 'lowTom', 0.7), hit(THIRD, 'lowTom', 0.85)],
  ],
  // 5: snare build
  [
    triplet('snare', 0.3, 0.35, 0.4),
    triplet('snare', 0.5, 0.55, 0.6),
    triplet('snare', 0.7, 0.75, 0.8),
    [hit(0, 'snare', 1), hit(SECOND, 'highTom', 0.8), hit(THIRD, 'lowTom', 0.9)],
  ],
  // 6: call and answer
  [
    [hit(0, 'snare', 0.9), hit(THIRD, 'snare', 0.7)],
    [hit(THIRD, 'highTom', 0.8)],
    [hit(0, 'snare', 0.9), hit(THIRD, 'snare', 0.7)],
    triplet('lowTom', 0.8, 0.65, 0.85),
  ],
].map(withFeet)

/** The last beat of the tune, with the bass's last root. */
const FINAL_HIT = [hit(0, 'crash', 0.9), hit(0, 'kickAccent', 0.9)]

/** The last bar of the tune: a fill on beats 1 to 3, then the final hit. Also chosen by ear. */
export const ENDINGS: readonly DrumBar[] = [
  // 1: triplets down the kit
  TRIPLETS_DOWN_THE_KIT,
  // 2: swung eighths
  [
    [hit(0, 'snare', 0.85), hit(THIRD, 'snare', 0.65)],
    [hit(0, 'highTom', 0.8), hit(THIRD, 'highTom', 0.65)],
    [hit(0, 'lowTom', 0.8), hit(THIRD, 'lowTom', 0.9)],
  ],
  // 3: snare build
  [
    triplet('snare', 0.35, 0.4, 0.5),
    triplet('snare', 0.6, 0.65, 0.75),
    [hit(0, 'snare', 0.95), hit(SECOND, 'highTom', 0.8), hit(THIRD, 'lowTom', 0.9)],
  ],
].map((fill) => [...withFeet(fill), FINAL_HIT])

/** The shortest form that gets chorus fills. In a shorter one, they'd hardly leave any groove. */
export const MIN_FILL_BARS = 4

/** One chorus of drums: the groove, then `lastBar`. */
export function scheduleDrums(
  lastBar: DrumBar,
  formBars: number,
  chorusIndex: number,
  countInBars = COUNT_IN_BARS,
): DrumHit[] {
  const start = chorusStartBar(chorusIndex, formBars, countInBars)
  return Array.from({ length: formBars }, (_, bar) =>
    (bar === formBars - 1 ? lastBar : GROOVE).flatMap((hits, beat) =>
      hits.map(({ offset, ...rest }) => ({ time: transportTime(start + bar, beat, offset * 4), ...rest })),
    ),
  ).flat()
}

/** Hi-hat clicks on every beat of the count-in bars. */
export function countInPattern(countInBars = COUNT_IN_BARS): DrumHit[] {
  const hits: DrumHit[] = []
  for (let bar = 0; bar < countInBars; bar++) {
    for (let beat = 0; beat < BEATS_PER_BAR; beat++) {
      hits.push({ time: transportTime(bar, beat), drum: 'hat', velocity: beat === 0 ? 0.9 : 0.7 })
    }
  }
  return hits
}

/** The fewest bars fetched at a time in loop mode, so a very short tune has time to fetch the next ones. */
export const MIN_LOOP_BARS = 8

/** How many choruses to fetch at a time in loop mode. */
export function loopBatch(formBars: number): number {
  return Math.max(1, Math.ceil(MIN_LOOP_BARS / formBars))
}

/** When to fetch the next chorus in loop mode: halfway through the current one. */
export function prefetchTime(chorusIndex: number, formBars: number, countInBars = COUNT_IN_BARS): string {
  return transportTime(chorusStartBar(chorusIndex, formBars, countInBars) + Math.floor(formBars / 2), 0)
}

/** Transport time at which playback should stop after `choruses` choruses. */
export function endTime(choruses: number, formBars: number, countInBars = COUNT_IN_BARS): string {
  return transportTime(chorusStartBar(choruses, formBars, countInBars), 0)
}
