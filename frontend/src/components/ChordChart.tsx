import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Chart, ChordType } from '../api'
import type { Position } from '../audio/engine'
import { BARS_PER_LINE } from '../notation/chartLayout'
import { renderChart, slashKey, type SpotRegion } from '../notation/renderChart'
import { formOf, type Form } from '../tune/edit'
import ChartSpots from './ChartSpots'

export interface ChartEditing {
  types: ChordType[]
  onChange: (form: Form) => void
}

export interface ChordChartProps {
  chart: Chart | null
  /** The beat being played, or null when stopped / counting in. */
  position?: Position | null
  /** Given while the chart is being edited. */
  editing?: ChartEditing | null
  /** The buttons above the chart. */
  toolbar?: ReactNode
}

const FALLBACK_WIDTH = 800
const CURRENT = 'current'

export default function ChordChart({ chart, position = null, editing = null, toolbar }: ChordChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const beatsRef = useRef<Map<string, SVGElement>>(new Map())
  const currentRef = useRef<SVGElement | null>(null)
  const lineRef = useRef<number | null>(null)
  const linesRef = useRef<number[]>([])
  const barsPerLineRef = useRef(BARS_PER_LINE)
  const [width, setWidth] = useState(0)
  const [fontsReady, setFontsReady] = useState(false)
  const [renderCount, setRenderCount] = useState(0)
  const [spots, setSpots] = useState<SpotRegion[]>([])
  const form = useMemo(() => chart && formOf(chart), [chart])

  // Track the container width so the chart re-flows on resize.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    setWidth(Math.floor(el.clientWidth) || FALLBACK_WIDTH)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const w = Math.floor(entries[0].contentRect.width)
      if (w > 0) setWidth(w)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // VexFlow's music fonts load asynchronously; re-render once they're ready.
  useEffect(() => {
    let cancelled = false
    void document.fonts?.ready.then(() => {
      if (!cancelled) setFontsReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const el = containerRef.current
    if (!el || !chart || width === 0) return
    const rendered = renderChart(el, chart, width)
    beatsRef.current = rendered.beats
    linesRef.current = rendered.lineOfBar
    if (rendered.barsPerLine !== barsPerLineRef.current) {
      barsPerLineRef.current = rendered.barsPerLine
      lineRef.current = null // the lines reflowed: scroll to the current one again
    }
    currentRef.current = null
    setSpots(rendered.spots)
    setRenderCount((n) => n + 1)
  }, [chart, width, fontsReady])

  // Move the highlight to the current beat; scroll when it reaches a new line.
  useEffect(() => {
    currentRef.current?.classList.remove(CURRENT)
    currentRef.current = null
    if (!position) {
      lineRef.current = null
      return
    }
    const el = beatsRef.current.get(slashKey(position.bar, position.beat))
    if (!el) return
    el.classList.add(CURRENT)
    currentRef.current = el
    const line = linesRef.current[position.bar]
    if (line !== lineRef.current) {
      lineRef.current = line
      el.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    }
  }, [position, renderCount])

  return (
    <section className="chart-panel" aria-label="Chord chart">
      {!chart && <p className="chart-empty">Loading chart…</p>}
      {toolbar}
      <div className="chart-scroll">
        <div ref={containerRef} className="chord-chart" data-testid="chord-chart" />
        {editing && form && (
          <ChartSpots form={form} regions={spots} types={editing.types} onChange={editing.onChange} />
        )}
      </div>
    </section>
  )
}
