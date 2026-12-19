import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import type { Chart } from '../api'
import { renderChart } from '../notation/renderChart'
import ChordChart from './ChordChart'

vi.mock('../notation/renderChart', () => ({
  renderChart: vi.fn(),
  slashKey: (bar: number, beat: number) => `${bar}:${beat}`,
}))

/** Fake render output: one SVG group per beat for 12 bars. */
function fakeSlashes() {
  const slashes = new Map<string, SVGElement>()
  scrolls = new Map()
  for (let bar = 0; bar < 12; bar++)
    for (let beat = 0; beat < 4; beat++) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      const scroll = vi.fn()
      g.scrollIntoView = scroll
      slashes.set(`${bar}:${beat}`, g)
      scrolls.set(`${bar}:${beat}`, scroll)
    }
  return slashes
}

let slashes: Map<string, SVGElement>
/** Bars per line the fake render reports. */
let barsPerLine = 4
/** Each slash's scrollIntoView mock, by "bar:beat". */
let scrolls: Map<string, Mock>
const scrolled = (bar: number, beat: number) => scrolls.get(`${bar}:${beat}`)!
const highlighted = () => [...slashes.entries()].filter(([, g]) => g.classList.contains('current')).map(([k]) => k)

const chart = (key: string): Chart => ({
  preset_id: 'blues-f',
  key,
  sections: [{ label: '', start_bar: 0 }],
  bars: [[{ symbol: `${key}7`, beats: 4 }]],
})

beforeEach(() => {
  barsPerLine = 4
  vi.mocked(renderChart).mockReset()
  vi.mocked(renderChart).mockImplementation(() => {
    slashes = fakeSlashes()
    const lineOfBar = Array.from({ length: 12 }, (_, bar) => Math.floor(bar / barsPerLine))
    return { beats: slashes, spots: [], height: 100, lineOfBar, barsPerLine, scale: 1 }
  })
})

describe('ChordChart', () => {
  it('shows a loading message until the chart arrives', () => {
    render(<ChordChart chart={null} />)
    expect(screen.getByText(/loading chart/i)).toBeInTheDocument()
    expect(renderChart).not.toHaveBeenCalled()
  })

  it('renders the chart into its container', () => {
    const c = chart('F')
    render(<ChordChart chart={c} />)
    expect(screen.getByRole('region', { name: 'Chord chart' })).toBeInTheDocument()
    expect(renderChart).toHaveBeenCalled()
    const [container, passed, width] = vi.mocked(renderChart).mock.calls.at(-1)!
    expect(container).toBe(screen.getByTestId('chord-chart'))
    expect(passed).toBe(c)
    expect(width).toBeGreaterThan(0)
  })

  it('re-renders when the chart changes', () => {
    const { rerender } = render(<ChordChart chart={chart('F')} />)
    const before = vi.mocked(renderChart).mock.calls.length
    rerender(<ChordChart chart={chart('G')} />)
    expect(vi.mocked(renderChart).mock.calls.length).toBeGreaterThan(before)
    expect(vi.mocked(renderChart).mock.calls.at(-1)![1].key).toBe('G')
  })

  it('does not re-render for the same chart object', () => {
    const c = chart('F')
    const { rerender } = render(<ChordChart chart={c} />)
    const before = vi.mocked(renderChart).mock.calls.length
    rerender(<ChordChart chart={c} />)
    expect(vi.mocked(renderChart).mock.calls.length).toBe(before)
  })

  describe('position highlight', () => {
    it('highlights nothing when there is no position', () => {
      render(<ChordChart chart={chart('F')} position={null} />)
      expect(highlighted()).toEqual([])
    })

    it('moves the highlight from beat to beat', () => {
      const c = chart('F')
      const { rerender } = render(<ChordChart chart={c} position={{ bar: 0, beat: 0 }} />)
      expect(highlighted()).toEqual(['0:0'])
      rerender(<ChordChart chart={c} position={{ bar: 0, beat: 1 }} />)
      expect(highlighted()).toEqual(['0:1'])
      rerender(<ChordChart chart={c} position={{ bar: 5, beat: 3 }} />)
      expect(highlighted()).toEqual(['5:3'])
    })

    it('clears the highlight when the position becomes null', () => {
      const c = chart('F')
      const { rerender } = render(<ChordChart chart={c} position={{ bar: 2, beat: 2 }} />)
      rerender(<ChordChart chart={c} position={null} />)
      expect(highlighted()).toEqual([])
    })

    it('scrolls only when the highlight reaches a new line', () => {
      const c = chart('F')
      const { rerender } = render(<ChordChart chart={c} position={{ bar: 0, beat: 0 }} />)
      expect(scrolled(0, 0)).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' })
      rerender(<ChordChart chart={c} position={{ bar: 3, beat: 3 }} />) // same line
      expect(scrolled(3, 3)).not.toHaveBeenCalled()
      rerender(<ChordChart chart={c} position={{ bar: 4, beat: 0 }} />) // next line
      expect(scrolled(4, 0)).toHaveBeenCalledTimes(1)
      rerender(<ChordChart chart={c} position={{ bar: 0, beat: 0 }} />) // wrap to top (loop)
      expect(scrolled(0, 0)).toHaveBeenCalledTimes(2)
    })

    it('scrolls at every second bar when the chart has two bars per line', () => {
      barsPerLine = 2
      const c = chart('F')
      const { rerender } = render(<ChordChart chart={c} position={{ bar: 0, beat: 0 }} />)
      rerender(<ChordChart chart={c} position={{ bar: 1, beat: 3 }} />) // same line
      expect(scrolled(1, 3)).not.toHaveBeenCalled()
      rerender(<ChordChart chart={c} position={{ bar: 2, beat: 0 }} />) // next line
      expect(scrolled(2, 0)).toHaveBeenCalledTimes(1)
    })

    it('scrolls to the current line again when the chart reflows to a different number of bars per line', () => {
      const pos = { bar: 5, beat: 0 }
      const { rerender } = render(<ChordChart chart={chart('F')} position={pos} />)
      rerender(<ChordChart chart={chart('G')} position={pos} />) // same 4 bars per line
      expect(scrolled(5, 0)).not.toHaveBeenCalled()
      barsPerLine = 2
      rerender(<ChordChart chart={chart('A')} position={pos} />)
      expect(scrolled(5, 0)).toHaveBeenCalledTimes(1)
    })

    it('re-applies the highlight after the chart re-renders', () => {
      const pos = { bar: 1, beat: 2 }
      const { rerender } = render(<ChordChart chart={chart('F')} position={pos} />)
      rerender(<ChordChart chart={chart('G')} position={pos} />)
      expect(highlighted()).toEqual(['1:2'])
    })

    it('ignores positions outside the chart', () => {
      render(<ChordChart chart={chart('F')} position={{ bar: 99, beat: 0 }} />)
      expect(highlighted()).toEqual([])
    })
  })
})
