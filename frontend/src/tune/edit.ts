// Editing a custom tune's chords: pure functions that return a new form.
import type { Chart, ChartChord, ChartSection } from '../api'

/** The id a custom tune has in the Tune menu and in the API's reply. */
export const CUSTOM_ID = 'custom'

/** What can be edited, and undone. */
export interface Form {
  bars: ChartChord[][]
  sections: ChartSection[]
}

/** The beats a chord can start on: 1 and 3, counted from 0. */
export const CHORD_BEATS = [0, 2] as const
export type ChordBeat = (typeof CHORD_BEATS)[number]

/** A place on the chart that can have a chord. */
export interface Spot {
  bar: number
  beat: ChordBeat
}

/** The chord written at a spot, or null if it's blank. */
export function chordAt(form: Form, { bar, beat }: Spot): string | null {
  let start = 0
  for (const chord of form.bars[bar] ?? []) {
    if (start === beat) return chord.symbol
    start += chord.beats
  }
  return null
}

/** A bar from what's written on beats 1 and 3. */
function makeBar(first: string | null, third: string | null): ChartChord[] {
  if (third === null) return [{ symbol: first, beats: 4 }]
  return [
    { symbol: first, beats: 2 },
    { symbol: third, beats: 2 },
  ]
}

/** Write a chord at a spot, or clear it with null. Returns the same form if nothing changes. */
export function setChord(form: Form, spot: Spot, symbol: string | null): Form {
  if (chordAt(form, spot) === symbol) return form
  const [first, third] = CHORD_BEATS.map((beat) =>
    beat === spot.beat ? symbol : chordAt(form, { bar: spot.bar, beat }),
  )
  return { ...form, bars: form.bars.map((bar, i) => (i === spot.bar ? makeBar(first, third) : bar)) }
}

/** The spot `steps` after this one in the form (before it, if negative), or null past either end. */
export function moveSpot(form: Form, { bar, beat }: Spot, steps: number): Spot | null {
  const index = bar * 2 + beat / 2 + steps
  if (index < 0 || index >= form.bars.length * 2) return null
  return { bar: Math.floor(index / 2), beat: CHORD_BEATS[index % 2] }
}

/** Whether there's a chord to start on. Without one, nothing can carry on. */
export function isPlayable(form: Form): boolean {
  return chordAt(form, { bar: 0, beat: 0 }) !== null
}

export function formOf(chart: Chart): Form {
  return { bars: chart.bars, sections: chart.sections }
}

/** A form and the ones before it, oldest first. */
export interface History {
  form: Form
  past: Form[]
}

export function startHistory(form: Form): History {
  return { form, past: [] }
}

/** Make a change that can be undone. If the form stays the same, so does the history. */
export function change(history: History, form: Form): History {
  return form === history.form ? history : { form, past: [...history.past, history.form] }
}

export function undo(history: History): History {
  const previous = history.past.at(-1)
  return previous ? { form: previous, past: history.past.slice(0, -1) } : history
}
