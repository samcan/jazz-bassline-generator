import { describe, expect, it } from 'vitest'
import type { Chart } from '../api'
import { beatCells, chordsOnBeats, layoutChart, lineOfBar, slashId, splitChordSymbol } from './chartLayout'

const bar = (...chords: [string, number][]) => chords.map(([symbol, beats]) => ({ symbol, beats }))

const blues: Chart = {
  preset_id: 'blues-f',
  key: 'F',
  sections: [{ label: '', start_bar: 0 }],
  bars: [
    bar(['F7', 4]),
    bar(['Bb7', 4]),
    bar(['F7', 4]),
    bar(['Cm7', 2], ['F7', 2]),
    bar(['Bb7', 4]),
    bar(['Bdim7', 4]),
    bar(['F7', 4]),
    bar(['Am7', 2], ['D7', 2]),
    bar(['Gm7', 4]),
    bar(['C7', 4]),
    bar(['F7', 2], ['D7', 2]),
    bar(['Gm7', 2], ['C7', 2]),
  ],
}

const rhythm: Chart = {
  preset_id: 'rhythm-bb',
  key: 'Bb',
  sections: [
    { label: 'A', start_bar: 0 },
    { label: 'A', start_bar: 8 },
    { label: 'B', start_bar: 16 },
    { label: 'A', start_bar: 24 },
  ],
  bars: Array.from({ length: 32 }, (_, i) => bar([`C${i}`, 4])),
}

describe('chordsOnBeats', () => {
  it('puts one chord on beat 1', () => {
    expect(chordsOnBeats(bar(['F7', 4]))).toEqual(['F7', null, null, null])
  })
  it('puts two chords on beats 1 and 3', () => {
    expect(chordsOnBeats(bar(['Cm7', 2], ['F7', 2]))).toEqual(['Cm7', null, 'F7', null])
  })
  it('handles four chords and uneven splits', () => {
    expect(chordsOnBeats(bar(['A', 1], ['B', 1], ['C', 1], ['D', 1]))).toEqual(['A', 'B', 'C', 'D'])
    expect(chordsOnBeats(bar(['A', 3], ['B', 1]))).toEqual(['A', null, null, 'B'])
  })
})

describe('layoutChart', () => {
  it('splits bars into lines of 4', () => {
    const lines = layoutChart(blues)
    expect(lines).toHaveLength(3)
    expect(lines.map((l) => l.length)).toEqual([4, 4, 4])
    expect(lines[1].map((b) => b.index)).toEqual([4, 5, 6, 7])
    expect(lines[2][3]).toMatchObject({ index: 11, line: 2, column: 3 })
    expect(layoutChart(rhythm)).toHaveLength(8)
  })

  it('puts clef and key signature at the start of each line, time signature only first', () => {
    const bars = layoutChart(blues).flat()
    expect(bars.filter((b) => b.clef).map((b) => b.index)).toEqual([0, 4, 8])
    expect(bars.filter((b) => b.keySignature).map((b) => b.index)).toEqual([0, 4, 8])
    expect(bars.filter((b) => b.timeSignature).map((b) => b.index)).toEqual([0])
  })

  it('uses double barlines between sections and an end barline at the end', () => {
    const bars = layoutChart(rhythm).flat()
    expect(bars.filter((b) => b.endBarline === 'double').map((b) => b.index)).toEqual([7, 15, 23])
    expect(bars.filter((b) => b.endBarline === 'end').map((b) => b.index)).toEqual([31])
    expect(bars.filter((b) => b.endBarline === 'single')).toHaveLength(28)
  })

  it('places rehearsal letters on section starts only', () => {
    const bars = layoutChart(rhythm).flat()
    expect(bars.filter((b) => b.section).map((b) => [b.index, b.section])).toEqual([
      [0, 'A'],
      [8, 'A'],
      [16, 'B'],
      [24, 'A'],
    ])
  })

  it('leaves unlabeled sections without letters or extra barlines', () => {
    const bars = layoutChart(blues).flat()
    expect(bars.every((b) => b.section === null)).toBe(true)
    expect(bars.filter((b) => b.endBarline === 'double')).toHaveLength(0)
  })

  it('carries chord symbols on beats', () => {
    const bars = layoutChart(blues).flat()
    expect(bars[3].beats).toEqual(['Cm7', null, 'F7', null])
    expect(bars[5].beats).toEqual(['Bdim7', null, null, null])
  })
})

describe('slashId and lineOfBar', () => {
  it('identifies each beat uniquely', () => {
    expect(slashId(0, 0)).toBe('slash-0-0')
    expect(slashId(31, 3)).toBe('slash-31-3')
    const ids = new Set<string>()
    for (let b = 0; b < 32; b++) for (let beat = 0; beat < 4; beat++) ids.add(slashId(b, beat))
    expect(ids.size).toBe(128)
  })
  it('maps bars to lines', () => {
    expect([0, 3, 4, 7, 8, 31].map(lineOfBar)).toEqual([0, 0, 1, 1, 2, 7])
  })
})

describe('splitChordSymbol', () => {
  it.each([
    ['F7', 'F', '', '7'],
    ['Bbmaj7', 'B', 'b', 'maj7'],
    ['F#dim7', 'F', '#', 'dim7'],
    ['Cm7', 'C', '', 'm7'],
    ['Eb6', 'E', 'b', '6'],
    ['G', 'G', '', ''],
  ])('%s', (symbol, root, accidental, quality) => {
    expect(splitChordSymbol(symbol)).toEqual({ root, accidental, quality })
  })
  it('rejects invalid symbols', () => {
    expect(() => splitChordSymbol('H7')).toThrow()
  })
})

describe('beatCells', () => {
  it('splits evenly spaced slashes into equal cells centered on each', () => {
    expect(beatCells([10, 30, 50, 70], 0, 100)).toEqual([
      { left: 0, right: 20 },
      { left: 20, right: 40 },
      { left: 40, right: 60 },
      { left: 60, right: 80 },
    ])
  })

  it('clamps the outer cells to the bar', () => {
    const cells = beatCells([10, 30, 50, 70], 5, 75)
    expect(cells[0].left).toBe(5)
    expect(cells[3].right).toBe(75)
  })

  it('meets halfway between uneven slashes', () => {
    const cells = beatCells([10, 20, 50, 60], 0, 100)
    expect(cells.map((c) => [c.left, c.right])).toEqual([
      [5, 15],
      [15, 35],
      [35, 55],
      [55, 65],
    ])
  })

  it('handles one or no slashes', () => {
    expect(beatCells([40], 0, 100)).toEqual([{ left: 0, right: 100 }])
    expect(beatCells([], 0, 100)).toEqual([])
  })
})
