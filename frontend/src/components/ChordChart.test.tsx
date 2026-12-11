import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Chart } from '../api'
import { renderChart } from '../notation/renderChart'
import ChordChart from './ChordChart'

vi.mock('../notation/renderChart', () => ({
  renderChart: vi.fn(() => ({ slashes: new Map(), height: 100 })),
}))

const chart = (key: string): Chart => ({
  preset_id: 'blues-f',
  key,
  sections: [{ label: '', start_bar: 0 }],
  bars: [[{ symbol: `${key}7`, beats: 4 }]],
})

beforeEach(() => vi.mocked(renderChart).mockClear())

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
})
