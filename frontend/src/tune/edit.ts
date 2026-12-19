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

export const START: Spot = { bar: 0, beat: 0 }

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

/** The longest tune, which is also the API's limit. */
export const MAX_BARS = 64
export const BLANK_BARS = 12
/** Room for names such as A or B2. */
export const MAX_SECTION_LENGTH = 3

const blankBar = (): ChartChord[] => [{ symbol: null, beats: 4 }]

/** A form with no chords, to start a tune from. */
export function blankForm(): Form {
  return { bars: Array.from({ length: BLANK_BARS }, blankBar), sections: [] }
}

/**
 * Put a blank bar at `index`, before the bar that is there now. Section
 * letters move with their bars, so a bar added before a section joins the
 * one before it. At the very start, the new bar takes the first bar's letter.
 */
export function addBar(form: Form, index: number): Form {
  if (form.bars.length >= MAX_BARS) return form
  return {
    bars: [...form.bars.slice(0, index), blankBar(), ...form.bars.slice(index)],
    sections: form.sections.map((s) =>
      s.start_bar >= index && s.start_bar > 0 ? { ...s, start_bar: s.start_bar + 1 } : s,
    ),
  }
}

/**
 * Delete a bar, unless it's the only one. If a section starts on it, its
 * letter moves to the section's next bar, or goes if that was its only one.
 */
export function deleteBar(form: Form, index: number): Form {
  if (form.bars.length <= 1 || index < 0 || index >= form.bars.length) return form
  const starts = new Set(form.sections.map((s) => s.start_bar))
  const onlyBar = starts.has(index + 1) || index === form.bars.length - 1
  return {
    bars: form.bars.filter((_, i) => i !== index),
    sections: form.sections
      .filter((s) => s.start_bar !== index || !onlyBar)
      .map((s) => (s.start_bar > index ? { ...s, start_bar: s.start_bar - 1 } : s)),
  }
}

/** The letter of the section that starts on this bar, or "". */
export function sectionAt(form: Form, bar: number): string {
  return form.sections.find((s) => s.start_bar === bar)?.label ?? ''
}

/** Start a section on this bar, rename the one that starts there, or remove its letter with "". */
export function setSection(form: Form, bar: number, text: string): Form {
  const label = text.trim().toUpperCase().slice(0, MAX_SECTION_LENGTH)
  if (label === sectionAt(form, bar)) return form
  const others = form.sections.filter((s) => s.start_bar !== bar)
  const sections = label ? [...others, { label, start_bar: bar }] : others
  return { ...form, sections: sections.toSorted((a, b) => a.start_bar - b.start_bar) }
}
