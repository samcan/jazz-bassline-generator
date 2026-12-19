// Pure layout logic for the chord chart (no VexFlow), so it can be unit tested.
import type { Chart, ChartChord } from '../api'

export const BARS_PER_LINE = 4
/** Bars per line when the chart is narrower than `FOUR_BAR_MIN_WIDTH`. */
export const NARROW_BARS_PER_LINE = 2
/** The narrowest chart, in pixels, that still fits four readable bars per line. */
export const FOUR_BAR_MIN_WIDTH = 480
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

/** Bars per line for a chart this many pixels wide: four, or two on narrow screens. */
export function barsPerLineFor(width: number): number {
  return width >= FOUR_BAR_MIN_WIDTH ? BARS_PER_LINE : NARROW_BARS_PER_LINE
}

/**
 * Share `total` pixels among bars that each need at least `mins[i]`: equal
 * shares when every bar fits in one, otherwise each bar that needs more gets
 * its minimum and the others share what's left equally. If the minimums
 * don't fit, each bar gets its minimum (the line is then wider than `total`).
 */
export function shareWidths(total: number, mins: number[]): number[] {
  const fixed = new Set<number>()
  for (;;) {
    const rest = mins.length - fixed.size
    if (rest === 0) return [...mins]
    const used = [...fixed].reduce((sum, i) => sum + mins[i], 0)
    const share = (total - used) / rest
    const grow = mins.findIndex((m, i) => !fixed.has(i) && m > share)
    if (grow === -1) return mins.map((m, i) => (fixed.has(i) ? m : share))
    // Fix the bar that needs the most, then share again among the others.
    let most = grow
    mins.forEach((m, i) => {
      if (!fixed.has(i) && m > mins[most]) most = i
    })
    fixed.add(most)
  }
}

/**
 * Split the bars into lines of `barsPerLine`. A section always starts a new
 * line, so the line before it can be shorter, and so can the last one.
 */
export function layoutChart(chart: Chart, barsPerLine = BARS_PER_LINE): BarLayout[][] {
  const sectionStarts = new Map(chart.sections.map((s) => [s.start_bar, s.label]))
  const last = chart.bars.length - 1
  const lines: BarLayout[][] = []
  chart.bars.forEach((bar, index) => {
    const label = sectionStarts.get(index)
    const full = lines.at(-1)?.length === barsPerLine
    if (index === 0 || full || label !== undefined) lines.push([])
    const line = lines.length - 1
    const column = lines[line].length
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
    lines[line].push(layout)
  })
  return lines
}

export function slashId(bar: number, beat: number): string {
  return `slash-${bar}-${beat}`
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
