// Draws a chord chart (rhythm slashes + chord symbols) with VexFlow into a container.
import { BarlineType, ChordSymbol, Formatter, Renderer, Stave, StaveNote, Voice } from 'vexflow'
import type { Chart } from '../api'
import { CHORD_BEATS, type Spot } from '../tune/edit'
import {
  BEATS_PER_BAR,
  barsPerLineFor,
  beatCells,
  layoutChart,
  shareWidths,
  splitChordSymbol,
  type BarLayout,
  type Barline,
} from './chartLayout'

export const LINE_HEIGHT = 120
export const TOP_MARGIN = 32
export const SIDE_MARGIN = 10

const BARLINES: Record<Barline, BarlineType> = {
  single: BarlineType.SINGLE,
  double: BarlineType.DOUBLE,
  end: BarlineType.END,
}

/**
 * A minor, diminished or half-diminished sign, then the rest of the quality.
 * The "m" of "maj7" isn't one.
 */
const SIGN = /^(min|m(?!aj)|-|dim|o|ø)(.*)$/

/** The signs drawn as a small raised glyph; the others are full-size text. */
const SIGN_GLYPHS: Record<string, string> = { dim: 'diminished', o: 'diminished', ø: 'halfDiminished' }

/** Superscript text, with the flat or sharp of an altered note (b5, #9) as a small glyph. */
function addSuperscript(cs: ChordSymbol, text: string): void {
  for (const part of text.split(/([b#])(?=\d)/)) {
    if (part === 'b' || part === '#') cs.addGlyphSuperscript(part)
    else if (part) cs.addTextSuperscript(part)
  }
}

/**
 * Build a VexFlow chord symbol: the root, its accidental and a minor sign at full
 * size, then the rest of the quality as superscript, with ° and ø as glyphs.
 */
export function makeChordSymbol(symbol: string): ChordSymbol {
  const { root, accidental, quality } = splitChordSymbol(symbol)
  const cs = new ChordSymbol().addText(root)
  if (accidental) cs.addGlyph(accidental)
  const [, sign, rest] = SIGN.exec(quality) ?? ['', '', quality]
  if (sign in SIGN_GLYPHS) cs.addGlyphSuperscript(SIGN_GLYPHS[sign])
  else if (sign) cs.addText(sign)
  addSuperscript(cs, rest)
  return cs
}

/** Gap between neighboring highlight cells, in pixels. */
export const CELL_GAP = 2

/** How far above the staff a spot reaches, to take in its chord symbol. */
export const SPOT_ABOVE = 48

/** Where a chord can be written, in pixels from the chart's top left corner. */
export interface SpotRegion extends Spot {
  left: number
  top: number
  width: number
  height: number
}

export interface RenderedChart {
  /** Beats 1 and 3 of every bar, in order, for editing. */
  spots: SpotRegion[]
  /** Highlight cell (an SVG group behind the slash) for each beat, keyed by "bar:beat". */
  beats: Map<string, SVGElement>
  height: number
  /** The line each bar is on. */
  lineOfBar: number[]
  /** 4, or 2 when the chart is narrow (see `barsPerLineFor`). */
  barsPerLine: number
  /** 1, or less when the chart is drawn smaller to fit a narrow screen. */
  scale: number
}

export function slashKey(bar: number, beat: number): string {
  return `${bar}:${beat}`
}

/** Smallest scale a narrow chart is drawn at; below it, the chart scrolls sideways instead. */
export const MIN_SCALE = 0.8
function makeStave(bar: BarLayout, key: string, x: number, y: number, width: number): Stave {
  const stave = new Stave(x, y, width)
  if (bar.clef) stave.addClef('treble')
  if (bar.keySignature) stave.addKeySignature(key)
  if (bar.timeSignature) stave.addTimeSignature('4/4')
  return stave
}

function makeVoice(bar: BarLayout): { notes: StaveNote[]; voice: Voice } {
  const notes: StaveNote[] = []
  for (let beat = 0; beat < BEATS_PER_BAR; beat++) {
    const note = new StaveNote({ keys: ['b/4'], duration: 'q', type: 's' })
    note.getStem()?.setVisibility(false) // lead-sheet slashes have no stems
    note.addClass('slash')
    const symbol = bar.beats[beat]
    if (symbol) note.addModifier(makeChordSymbol(symbol), 0)
    notes.push(note)
  }
  const voice = new Voice({ numBeats: BEATS_PER_BAR, beatValue: 4 }).addTickables(notes)
  return { notes, voice }
}

/**
 * How wide a bar must be, at full size: the room before its first slash (clef,
 * key and time signature), what VexFlow's formatter needs for the slashes and
 * chord symbols, and the padding it keeps clear at the end of the bar
 * (`Stave.defaultPadding`, 22 px).
 */
export function barSpace(bar: BarLayout, key: string): { start: number; min: number } {
  const probe = makeStave(bar, key, 0, 0, 500)
  const start = probe.getNoteStartX() - probe.getX()
  const end = probe.getX() + 500 - probe.getNoteEndX()
  const { voice } = makeVoice(bar)
  const notes = new Formatter().joinVoices([voice]).preCalculateMinTotalWidth([voice])
  return { start, min: start + notes + Stave.defaultPadding + end }
}

/**
 * Render `chart` into `container` (replacing its contents) at the given pixel width.
 * Every line has 4 bars, or 2 when the chart is narrow, or fewer at the end of
 * a section: those bars keep their usual width. Each bar gets at least
 * the width its contents need (`barSpace`); the first bar of a line is wider,
 * for the clef and key signature. If a line doesn't fit, the whole chart is
 * drawn smaller, down to `MIN_SCALE`, and beyond that it is wider than `width`
 * and the container scrolls.
 */
export function renderChart(container: HTMLDivElement, chart: Chart, width: number): RenderedChart {
  container.innerHTML = ''
  const barsPerLine = barsPerLineFor(width)
  const lines = layoutChart(chart, barsPerLine)
  const spaces = lines.map((line) => line.map((bar) => barSpace(bar, chart.key)))
  const needed = Math.max(...spaces.map((line) => 2 * SIDE_MARGIN + line.reduce((sum, b) => sum + b.min, 0)))

  const plainStart = Math.min(...spaces.flat().map((b) => b.start)) // of a bar without a clef

  // Lay the chart out in drawing units, then scale it to the pixels available.
  const scale = needed <= width ? 1 : Math.max(MIN_SCALE, width / needed)
  const drawWidth = Math.max(width / scale, needed)
  const drawHeight = TOP_MARGIN + lines.length * LINE_HEIGHT
  const height = Math.ceil(drawHeight * scale)
  const renderer = new Renderer(container, Renderer.Backends.SVG)
  renderer.resize(Math.ceil(drawWidth * scale), height)
  // VexFlow also sets the container's width to the SVG's. Clear it, so the
  // container stays as wide as the page allows and scrolls a wider chart.
  container.style.removeProperty('width')
  const ctx = renderer.getContext()
  if (scale !== 1) ctx.scale(scale, scale)
  const beats = new Map<string, SVGElement>()
  const spots: SpotRegion[] = []

  lines.forEach((line, lineIdx) => {
    const y = TOP_MARGIN + lineIdx * LINE_HEIGHT
    let x = SIDE_MARGIN
    // Share the line's width among its bars and any missing from a short line, past the room for each bar's clef and key signature.
    const space = spaces[lineIdx]
    const missing = barsPerLine - line.length
    const starts = space.reduce((sum, b) => sum + b.start, missing * plainStart)
    const shares = shareWidths(drawWidth - 2 * SIDE_MARGIN - starts, [
      ...space.map((b) => b.min - b.start),
      ...Array<number>(missing).fill(0),
    ])

    line.forEach((bar, i) => {
      const w = space[i].start + shares[i]
      const stave = makeStave(bar, chart.key, x, y, w)
      if (bar.section) stave.setSection(bar.section, -24, -4)
      stave.setEndBarType(BARLINES[bar.endBarline])
      stave.setContext(ctx).draw()

      const { notes, voice } = makeVoice(bar)
      notes.forEach((n) => n.setStave(stave)) // so note positions are absolute
      new Formatter().joinVoices([voice]).formatToStave([voice], stave)

      // Highlight cells span the staff from top line to bottom line. They're
      // drawn before the slashes so they sit behind them; CSS fills the current one.
      const top = stave.getYForLine(0)
      const bottom = stave.getYForLine(4)
      const centers = notes.map((n) => (n.getNoteHeadBeginX() + n.getNoteHeadEndX()) / 2)
      const cells = beatCells(centers, stave.getNoteStartX(), stave.getNoteEndX())
      for (const beat of CHORD_BEATS) {
        const { left } = cells[beat]
        spots.push({
          bar: bar.index,
          beat,
          left: left * scale,
          top: (top - SPOT_ABOVE) * scale,
          width: (cells[beat + 1].right - left) * scale,
          height: (bottom - top + SPOT_ABOVE) * scale,
        })
      }
      cells.forEach((cell, beat) => {
        ctx.save()
        const group = ctx.openGroup('beat-highlight') as SVGElement
        ctx.setFillStyle('none')
        ctx.fillRect(cell.left + CELL_GAP / 2, top, cell.right - cell.left - CELL_GAP, bottom - top)
        ctx.closeGroup()
        ctx.restore()
        group.classList.add('beat-highlight') // VexFlow prefixes its own class with "vf-"
        group.setAttribute('data-bar', String(bar.index))
        group.setAttribute('data-beat', String(beat))
        beats.set(slashKey(bar.index, beat), group)
      })

      voice.draw(ctx, stave)
      x += w
    })
  })

  return { beats, spots, height, lineOfBar: lines.flat().map((bar) => bar.line), barsPerLine, scale }
}
