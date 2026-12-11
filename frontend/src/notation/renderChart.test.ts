import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Chart } from '../api'
import * as VF from '../test/vexflowMock'
import { CELL_GAP, MIN_WIDTH, makeChordSymbol, renderChart, slashKey } from './renderChart'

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

let container: HTMLDivElement
beforeEach(() => {
  VF.resetVexflowMock()
  container = document.createElement('div')
})

describe('renderChart', () => {
  it('draws one stave per bar with four stemless slashes each', () => {
    const out = renderChart(container, blues, 800)
    expect(drawn()).toHaveLength(12)
    expect(VF.StaveNote.instances).toHaveLength(48)
    expect(VF.StaveNote.instances.every((n) => n.struct.type === 's' && n.struct.duration === 'q')).toBe(true)
    expect(VF.StaveNote.instances.every((n) => !n.stemVisible)).toBe(true)
    expect(VF.Formatter.instances).toHaveLength(12)
    expect(VF.Voice.instances.every((v) => v.drawn && v.tickables.length === 4)).toBe(true)
    expect(out.beats.size).toBe(48)
  })

  it('sizes the SVG for the number of lines and the width', () => {
    renderChart(container, blues, 900)
    const r = VF.Renderer.instances[0]
    expect(r.width).toBe(900)
    expect(r.height).toBeGreaterThan(0)
    renderChart(container, rhythm, 100)
    const r2 = VF.Renderer.instances[1]
    expect(r2.width).toBe(MIN_WIDTH)
    expect(r2.height).toBeGreaterThan(r.height)
  })

  it("leaves the container's width to CSS, so a chart wider than the page scrolls", () => {
    container.style.width = '480px' // as VexFlow sets it
    renderChart(container, blues, 300)
    expect(container.style.width).toBe('')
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
    const notes = VF.StaveNote.instances
    const symbols = notes.map((n) => n.modifiers.map((m) => m.text).join(''))
    expect(symbols.slice(0, 4)).toEqual(['F^7', '', '', ''])
    expect(symbols.slice(12, 16)).toEqual(['C^m7', '', 'F^7', ''])
    expect(symbols[20]).toBe('B^[diminished]^7')
    expect(symbols[4]).toBe('B^[b]^7')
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
      const notes = VF.StaveNote.instances.slice(bar * 4, bar * 4 + 4)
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
    ['Bbmaj7', 'B^[b]^maj7'],
    ['F#7', 'F^[#]^7'],
    ['Cm7', 'C^m7'],
    ['G#dim7', 'G^[#]^[diminished]^7'],
    ['D6', 'D^6'],
    ['G', 'G'],
  ])('%s', (symbol, text) => {
    expect((makeChordSymbol(symbol) as unknown as VF.ChordSymbol).text).toBe(text)
  })
})
