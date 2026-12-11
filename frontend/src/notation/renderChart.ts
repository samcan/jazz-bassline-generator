// Draws a chord chart (rhythm slashes + chord symbols) with VexFlow into a container.
import { BarlineType, ChordSymbol, Formatter, Renderer, Stave, StaveNote } from 'vexflow'
import type { Chart } from '../api'
import { BEATS_PER_BAR, layoutChart, splitChordSymbol, type Barline } from './chartLayout'

export const LINE_HEIGHT = 120
export const TOP_MARGIN = 32
export const SIDE_MARGIN = 10
export const MIN_WIDTH = 480

const BARLINES: Record<Barline, BarlineType> = {
  single: BarlineType.SINGLE,
  double: BarlineType.DOUBLE,
  end: BarlineType.END,
}

/** Build a VexFlow chord symbol: root, accidental glyph, quality as superscript. */
export function makeChordSymbol(symbol: string): ChordSymbol {
  const { root, accidental, quality } = splitChordSymbol(symbol)
  const cs = new ChordSymbol().addText(root)
  if (accidental) cs.addGlyphSuperscript(accidental)
  if (quality.startsWith('dim')) {
    cs.addGlyphSuperscript('diminished')
    if (quality.length > 3) cs.addTextSuperscript(quality.slice(3))
  } else if (quality) {
    cs.addTextSuperscript(quality)
  }
  return cs
}

export interface RenderedChart {
  /** SVG group for each slash, keyed by "bar:beat". */
  slashes: Map<string, SVGElement>
  height: number
}

export function slashKey(bar: number, beat: number): string {
  return `${bar}:${beat}`
}

/**
 * Render `chart` into `container` (replacing its contents) at the given pixel width.
 * Every line has 4 bars; the first bar of a line is widened to fit clef/key/time.
 */
export function renderChart(container: HTMLDivElement, chart: Chart, width: number): RenderedChart {
  container.innerHTML = ''
  const lines = layoutChart(chart)
  const totalWidth = Math.max(width, MIN_WIDTH)
  const height = TOP_MARGIN + lines.length * LINE_HEIGHT
  const renderer = new Renderer(container, Renderer.Backends.SVG)
  renderer.resize(totalWidth, height)
  // VexFlow also sets the container's width to the SVG's. Clear it, so the
  // container stays as wide as the page allows and scrolls a wider chart.
  container.style.removeProperty('width')
  const ctx = renderer.getContext()
  const slashes = new Map<string, SVGElement>()
  const usable = totalWidth - 2 * SIDE_MARGIN

  lines.forEach((line, lineIdx) => {
    const y = TOP_MARGIN + lineIdx * LINE_HEIGHT
    let x = SIDE_MARGIN

    // Measure how much room the line's opening modifiers need.
    const first = line[0]
    const probe = new Stave(0, 0, 200)
    if (first.clef) probe.addClef('treble')
    if (first.keySignature) probe.addKeySignature(chart.key)
    if (first.timeSignature) probe.addTimeSignature('4/4')
    const modifierWidth = probe.getNoteStartX() - probe.getX()
    const barWidth = (usable - modifierWidth) / line.length

    for (const bar of line) {
      const w = bar.column === 0 ? barWidth + modifierWidth : barWidth
      const stave = new Stave(x, y, w)
      if (bar.clef) stave.addClef('treble')
      if (bar.keySignature) stave.addKeySignature(chart.key)
      if (bar.timeSignature) stave.addTimeSignature('4/4')
      if (bar.section) stave.setSection(bar.section, -24, -4)
      stave.setEndBarType(BARLINES[bar.endBarline])
      stave.setContext(ctx).draw()

      const notes: StaveNote[] = []
      for (let beat = 0; beat < BEATS_PER_BAR; beat++) {
        const note = new StaveNote({ keys: ['b/4'], duration: 'q', type: 's' })
        note.getStem()?.setVisibility(false) // lead-sheet slashes have no stems
        note.addClass('slash')
        const symbol = bar.beats[beat]
        if (symbol) note.addModifier(makeChordSymbol(symbol), 0)
        notes.push(note)
      }
      Formatter.FormatAndDraw(ctx, stave, notes)

      notes.forEach((note, beat) => {
        const el = note.getSVGElement()
        if (el) {
          el.setAttribute('data-bar', String(bar.index))
          el.setAttribute('data-beat', String(beat))
          slashes.set(slashKey(bar.index, beat), el)
        }
      })
      x += w
    }
  })

  return { slashes, height }
}
