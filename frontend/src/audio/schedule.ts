// Pure timing helpers (no audio) so they can be unit tested.
import type { NoteEvent } from '../api'

export const BEATS_PER_BAR = 4
export const COUNT_IN_BARS = 1

export type Drum = 'ride' | 'hat' | 'kick'

export interface DrumHit {
  time: string // Tone.js "bars:quarters:sixteenths", relative to the bar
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

/** One bar of swing drums: ride "ding, ding-da, ding, ding-da", hat on 2 & 4, feathered kick. */
export function drumPattern(): DrumHit[] {
  const hits: DrumHit[] = []
  for (let beat = 0; beat < BEATS_PER_BAR; beat++) {
    hits.push({ time: transportTime(0, beat), drum: 'ride', velocity: beat % 2 === 1 ? 0.75 : 0.65 })
    hits.push({ time: transportTime(0, beat), drum: 'kick', velocity: 0.7 })
    if (beat % 2 === 1) {
      hits.push({ time: transportTime(0, beat), drum: 'hat', velocity: 0.7 })
      // Swung skip note on the "and" (Transport swing delays the off-beat eighth).
      hits.push({ time: transportTime(0, beat, 2), drum: 'ride', velocity: 0.5, skip: true })
    }
  }
  return hits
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
