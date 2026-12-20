import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Chart } from '../api'
import * as VF from '../test/vexflowMock'
import { layoutChart } from './chartLayout'
import { CELL_GAP, MIN_SCALE, SPOT_ABOVE, barSpace, makeChordSymbol, renderChart, slashKey } from './renderChart'

vi.mock('vexflow', () => import('../test/vexflowMock'))

const chartOf = (key: string, rows: string[], sections = [{ label: '', start_bar: 0 }]): Chart => ({
  preset_id: 'x',
  key,
  sections,
  bars: rows.map((r) => {
    const s = r.split(' ')
    return s.map((symbol) => ({ symbol, beats: 4 / s.length }))
  }),
})

const blues = chartOf('F', [
  'F7',
  'Bb7',
  'F7',
  'Cm7 F7',
  'Bb7',
  'Bdim7',
  'F7',
  'Am7 D7',
  'Gm7',
  'C7',
  'F7 D7',
  'Gm7 C7',
])

const rhythm = chartOf(
  'D',
  Array.from({ length: 32 }, () => 'D6 B7'),
  [
    { label: 'A', start_bar: 0 },
    { label: 'A', start_bar: 8 },
    { label: 'B', start_bar: 16 },
    { label: 'A', start_bar: 24 },
  ],
)

const drawn = () => VF.Stave.instances.filter((s) => s.drawn)
/** The slashes drawn on a stave (renderChart also builds unplaced ones to measure each bar). */
const placed = () => VF.StaveNote.instances.filter((n) => n.stave)

let container: HTMLDivElement
beforeEach(() => {
  VF.resetVexflowMock()
  container = document.createElement('div')
})

describe('renderChart', () => {
  it('draws one stave per bar with four stemless slashes each', () => {
    const out = renderChart(container, blues, 800)
    expect(drawn()).toHaveLength(12)
    expect(placed()).toHaveLength(48)
    expect(VF.StaveNote.instances.every((n) => n.struct.type === 's' && n.struct.duration === 'q')).toBe(true)
    expect(VF.StaveNote.instances.every((n) => !n.stemVisible)).toBe(true)
    expect(VF.Formatter.instances.filter((f) => f.formatToStave.mock.calls.length)).toHaveLength(12)
    const voices = VF.Voice.instances.filter((v) => v.drawn)
    expect(voices).toHaveLength(12)
    expect(voices.every((v) => v.tickables.length === 4)).toBe(true)
    expect(out.beats.size).toBe(48)
  })

  it('sizes the SVG for the number of lines and the width', () => {
    renderChart(container, blues, 900)
    const r = VF.Renderer.instances[0]
    expect(r.width).toBe(900)
    expect(r.height).toBeGreaterThan(0)
    renderChart(container, rhythm, 900)
    expect(VF.Renderer.instances[1].height).toBeGreaterThan(r.height)
  })

  it("leaves the container's width to CSS, so a chart wider than the page scrolls", () => {
    container.style.width = '480px' // as VexFlow sets it
    renderChart(container, blues, 300)
    expect(container.style.width).toBe('')
  })

  it('lays out 2 bars per line on a narrow chart, filling the width', () => {
    const out = renderChart(container, blues, 440)
    expect(out.barsPerLine).toBe(2)
    expect(out.scale).toBe(1)
    const staves = drawn()
    const rows = [...new Set(staves.map((s) => s.y))]
    expect(rows).toHaveLength(6)
    for (const y of rows) {
      const line = staves.filter((s) => s.y === y)
      expect(line).toHaveLength(2)
      expect(line[1].x + line[1].width).toBeCloseTo(440 - 10)
    }
    expect(renderChart(container, blues, 800).barsPerLine).toBe(4)
  })

  describe('bar widths', () => {
    // With the mock: a bar needs its start (10 px, plus 20 per clef, key or time
    // signature), 20 per slash and 25 per chord symbol, 22 of end padding and 10
    // after the notes. The widest 2-bar line of the test chart ("F7 D7 | Gm7 C7") needs 404.
    const widest = 404

    it("works out each bar's minimum width from its contents", () => {
      const [first, second] = layoutChart(blues, 2)[0]
      expect(barSpace(first, 'F')).toEqual({ start: 70, min: 70 + 105 + 22 + 10 })
      expect(barSpace(second, 'F')).toEqual({ start: 10, min: 10 + 105 + 22 + 10 })
      const twoChords = layoutChart(blues, 2)[1][1] // Cm7 F7
      expect(barSpace(twoChords, 'F').min).toBe(10 + 130 + 22 + 10)
    })

    it('gives every bar at least its minimum width', () => {
      renderChart(container, rhythm, 900)
      const lines = layoutChart(rhythm, 4)
      const staves = drawn()
      lines.flat().forEach((bar, i) => {
        expect(staves[i].width).toBeGreaterThanOrEqual(barSpace(bar, 'D').min - 1e-9)
      })
    })

    it('draws the chart smaller when a line does not fit, keeping the layout', () => {
      const out = renderChart(container, blues, 340)
      expect(out.scale).toBeCloseTo(340 / widest)
      const r = VF.Renderer.instances[0]
      expect(r.width).toBe(340)
      expect(r.ctx.scaled).toEqual([out.scale, out.scale])
      const staves = drawn()
      const lastOfLine = staves.filter((_, i) => i % 2 === 1)
      for (const s of lastOfLine) expect(s.x + s.width).toBeCloseTo(widest - 10) // in drawing units
    })

    it(`stops shrinking at ${MIN_SCALE * 100}% and makes the chart wider than the container, so it scrolls`, () => {
      const out = renderChart(container, blues, 300)
      expect(out.scale).toBe(MIN_SCALE)
      expect(VF.Renderer.instances[0].width).toBe(Math.ceil(widest * MIN_SCALE))
      expect(VF.Renderer.instances[0].width).toBeGreaterThan(300)
    })

    it('draws at full size when the chart fits', () => {
      const out = renderChart(container, blues, 800)
      expect(out.scale).toBe(1)
      expect(VF.Renderer.instances[0].ctx.scaled).toBeNull()
    })
  })

  it('puts clef and key signature on the first stave of each line, 4/4 only on the first', () => {
    renderChart(container, blues, 800)
    const staves = drawn()
    expect(staves.filter((s) => s.clef === 'treble').map((s) => staves.indexOf(s))).toEqual([0, 4, 8])
    expect(staves.filter((s) => s.keySignature === 'F').map((s) => staves.indexOf(s))).toEqual([0, 4, 8])
    expect(staves.filter((s) => s.timeSignature === '4/4').map((s) => staves.indexOf(s))).toEqual([0])
  })

  it('lays out 4 bars per line, filling the width', () => {
    renderChart(container, blues, 800)
    const staves = drawn()
    const rows = [...new Set(staves.map((s) => s.y))]
    expect(rows).toHaveLength(3)
    for (const y of rows) {
      const line = staves.filter((s) => s.y === y)
      expect(line).toHaveLength(4)
      const end = line[3].x + line[3].width
      expect(end).toBeCloseTo(800 - 10)
      // first bar is wider (it carries clef/key)
      expect(line[0].width).toBeGreaterThan(line[1].width)
    }
  })

  it('keeps the usual bar width on a short line, and says which line each bar is on', () => {
    const uneven: Chart = {
      ...rhythm,
      sections: [
        { label: 'A', start_bar: 0 },
        { label: 'B', start_bar: 9 },
      ],
      bars: rhythm.bars.slice(0, 14),
    }
    const out = renderChart(container, uneven, 900)
    expect(out.lineOfBar).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 3, 3, 3, 3, 4])
    const staves = drawn()
    expect(staves[8].width).toBeCloseTo(staves[4].width) // alone on its line
    expect(staves[8].endBarType).toBe(VF.BarlineType.DOUBLE)
    expect(staves[13].x).toBe(staves[9].x)
    expect(new Set(staves.map((s) => s.y)).size).toBe(5)
    expect(renderChart(container, uneven, 440).lineOfBar.slice(6, 12)).toEqual([3, 3, 4, 5, 5, 6])
  })

  it('draws rehearsal letters and section/end barlines', () => {
    renderChart(container, rhythm, 800)
    const staves = drawn()
    expect(staves.filter((s) => s.section).map((s) => [staves.indexOf(s), s.section])).toEqual([
      [0, 'A'],
      [8, 'A'],
      [16, 'B'],
      [24, 'A'],
    ])
    expect(staves.filter((s) => s.endBarType === VF.BarlineType.DOUBLE).map((s) => staves.indexOf(s))).toEqual([
      7, 15, 23,
    ])
    expect(staves[31].endBarType).toBe(VF.BarlineType.END)
  })

  it('attaches chord symbols to the right beats', () => {
    renderChart(container, blues, 800)
    const notes = placed()
    const symbols = notes.map((n) => n.modifiers.map((m) => m.text).join(''))
    expect(symbols.slice(0, 4)).toEqual(['F^7', '', '', ''])
    expect(symbols.slice(12, 16)).toEqual(['Cm^7', '', 'F^7', ''])
    expect(symbols[20]).toBe('B^[diminished]^7')
    expect(symbols[4]).toBe('B[b]^7')
  })

  it('returns a tagged highlight cell for each beat', () => {
    const out = renderChart(container, blues, 800)
    const el = out.beats.get(slashKey(3, 2))!
    expect(el.getAttribute('data-bar')).toBe('3')
    expect(el.getAttribute('data-beat')).toBe('2')
    expect(el.classList.contains('beat-highlight')).toBe(true)
    expect(slashKey(11, 3)).toBe('11:3')
    expect(VF.StaveNote.instances.every((n) => n.classes.includes('slash'))).toBe(true)
  })

  it('returns a spot for beats 1 and 3 of every bar, over the chord symbol and half the staff', () => {
    const { spots } = renderChart(container, blues, 800)
    const { rects } = VF.Renderer.instances[0].ctx
    const staves = drawn()
    expect(spots).toHaveLength(24)
    expect(spots.slice(0, 3).map((s) => [s.bar, s.beat])).toEqual([
      [0, 0],
      [0, 2],
      [1, 0],
    ])
    spots.forEach((spot, i) => {
      const [first, last] = [rects[i * 2], rects[i * 2 + 1]]
      expect(spot.left).toBeCloseTo(first.x - CELL_GAP / 2)
      expect(spot.left + spot.width).toBeCloseTo(last.x + last.w + CELL_GAP / 2)
      expect(spot.top).toBe(staves[spot.bar].getYForLine(0) - SPOT_ABOVE)
      expect(spot.top + spot.height).toBe(staves[spot.bar].getYForLine(4))
    })
  })

  it('gives the spots in pixels when the chart is drawn smaller', () => {
    const { spots, scale } = renderChart(container, blues, 340)
    const { rects } = VF.Renderer.instances[0].ctx
    expect(scale).toBeLessThan(1)
    expect(spots[5].left).toBeCloseTo((rects[10].x - CELL_GAP / 2) * scale)
    expect(spots[5].top).toBeCloseTo((rects[10].y - SPOT_ABOVE) * scale)
  })

  it('draws highlight cells from the top staff line to the bottom one', () => {
    renderChart(container, blues, 800)
    const ctx = VF.Renderer.instances[0].ctx
    const staves = drawn()
    expect(ctx.rects).toHaveLength(48)
    ctx.rects.forEach((r, i) => {
      const stave = staves[Math.floor(i / 4)]
      expect(r.y).toBe(stave.getYForLine(0))
      expect(r.y + r.h).toBe(stave.getYForLine(4))
    })
  })

  it('centers one equal-width cell on each slash, inside the bar', () => {
    renderChart(container, blues, 800)
    const rects = VF.Renderer.instances[0].ctx.rects
    const staves = drawn()
    for (let bar = 0; bar < 12; bar++) {
      const cells = rects.slice(bar * 4, bar * 4 + 4)
      const notes = placed().slice(bar * 4, bar * 4 + 4)
      cells.forEach((c, beat) => {
        const center = (notes[beat].getNoteHeadBeginX() + notes[beat].getNoteHeadEndX()) / 2
        expect(c.x + c.w / 2).toBeCloseTo(center)
        expect(c.w).toBeCloseTo(cells[0].w)
        expect(c.x).toBeGreaterThanOrEqual(staves[bar].getNoteStartX())
        expect(c.x + c.w).toBeLessThanOrEqual(staves[bar].getNoteEndX())
      })
      // neighbors leave a small gap
      expect(cells[1].x - (cells[0].x + cells[0].w)).toBeCloseTo(CELL_GAP)
    }
  })

  it('draws cells unfilled and restores the fill style for later drawing', () => {
    renderChart(container, blues, 800)
    const ctx = VF.Renderer.instances[0].ctx
    expect(ctx.rects.every((r) => r.fill === 'none')).toBe(true)
    expect(ctx.fillStyle).toBe('black')
  })

  it('clears the container before re-rendering', () => {
    container.innerHTML = '<span>old</span>'
    renderChart(container, blues, 800)
    expect(container.querySelector('span')).toBeNull()
  })
})

describe('makeChordSymbol', () => {
  it.each([
    ['F7', 'F^7'],
    ['Bbmaj7', 'B[b]^maj7'],
    ['F#7', 'F[#]^7'],
    ['Cm7', 'Cm^7'],
    ['Ebm6', 'E[b]m^6'],
    ['Cm', 'Cm'],
    ['F#m7b5', 'F[#]m^7^[b]^5'],
    ['Cm(maj7)', 'Cm^(maj7)'],
    ['CmMaj7', 'Cm^Maj7'],
    ['Cmmaj7', 'Cm^maj7'],
    ['CmM7', 'Cm^M7'],
    ['Cmin9', 'Cmin^9'],
    ['Cminmaj7', 'Cmin^maj7'],
    ['Eb-6', 'E[b]-^6'],
    ['C7b9', 'C^7^[b]^9'],
    ['Bb7b9', 'B[b]^7^[b]^9'],
    ['Cmaj', 'C^maj'],
    ['CM7', 'C^M7'],
    ['Cdim7', 'C^[diminished]^7'],
    ['G#dim7', 'G[#]^[diminished]^7'],
    ['Co7', 'C^[diminished]^7'],
    ['F#ø', 'F[#]^[halfDiminished]'],
    ['D6', 'D^6'],
    ['G', 'G'],
  ])('%s', (symbol, text) => {
    expect((makeChordSymbol(symbol) as unknown as VF.ChordSymbol).text).toBe(text)
  })
})
