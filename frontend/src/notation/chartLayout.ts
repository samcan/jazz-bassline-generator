// Pure layout logic for the chord chart (no VexFlow), so it can be unit tested.
import type { Chart, ChartChord } from '../api'

export const BARS_PER_LINE = 4
export const BEATS_PER_BAR = 4

export type Barline = 'single' | 'double' | 'end'

export interface BarLayout {
  index: number // bar index within the form
  line: number
  column: number
  clef: boolean
  keySignature: boolean
  timeSignature: boolean
  endBarline: Barline
  /** Rehearsal letter if a labeled section starts on this bar. */
  section: string | null
  /** One entry per beat: the chord symbol starting on that beat, or null. */
  beats: (string | null)[]
}

export interface ChordParts {
  root: string // letter A-G
  accidental: '' | 'b' | '#'
  quality: string // e.g. 'm7', 'maj7', '7', 'dim7'
}

/** Place each chord of a bar on the beat where it starts. */
export function chordsOnBeats(bar: ChartChord[]): (string | null)[] {
  const beats: (string | null)[] = Array(BEATS_PER_BAR).fill(null)
  let beat = 0
  for (const chord of bar) {
    if (beat < BEATS_PER_BAR) beats[beat] = chord.symbol
    beat += chord.beats
  }
  return beats
}

export function layoutChart(chart: Chart): BarLayout[][] {
  const sectionStarts = new Map(chart.sections.map((s) => [s.start_bar, s.label]))
  const last = chart.bars.length - 1
  const lines: BarLayout[][] = []
  chart.bars.forEach((bar, index) => {
    const line = Math.floor(index / BARS_PER_LINE)
    const column = index % BARS_PER_LINE
    const label = sectionStarts.get(index)
    let endBarline: Barline = 'single'
    if (index === last) endBarline = 'end'
    else if (sectionStarts.has(index + 1)) endBarline = 'double'
    const layout: BarLayout = {
      index,
      line,
      column,
      clef: column === 0,
      keySignature: column === 0,
      timeSignature: index === 0,
      endBarline,
      section: label ? label : null,
      beats: chordsOnBeats(bar),
    }
    if (!lines[line]) lines[line] = []
    lines[line].push(layout)
  })
  return lines
}

export function slashId(bar: number, beat: number): string {
  return `slash-${bar}-${beat}`
}

export function lineOfBar(bar: number): number {
  return Math.floor(bar / BARS_PER_LINE)
}

/** Split 'Bbmaj7' into { root: 'B', accidental: 'b', quality: 'maj7' }. */
export function splitChordSymbol(symbol: string): ChordParts {
  const m = /^([A-G])([b#]?)(.*)$/.exec(symbol)
  if (!m) throw new Error(`Invalid chord symbol: ${symbol}`)
  return { root: m[1], accidental: m[2] as ChordParts['accidental'], quality: m[3] }
}

export interface Cell {
  left: number
  right: number
}

/**
 * Split a bar into one highlight cell per beat, centered on each slash.
 * Cells meet halfway between neighboring slashes; the outer edges mirror that
 * spacing, clamped so they stay within `left` and `right`.
 */
export function beatCells(centers: number[], left: number, right: number): Cell[] {
  const n = centers.length
  if (n === 0) return []
  if (n === 1) return [{ left, right }]
  return centers.map((c, i) => ({
    left: i === 0 ? Math.max(left, c - (centers[1] - c) / 2) : (centers[i - 1] + c) / 2,
    right: i === n - 1 ? Math.min(right, c + (c - centers[n - 2]) / 2) : (c + centers[i + 1]) / 2,
  }))
}
