import { useEffect, useRef, useState } from 'react'
import type { Chart } from '../api'
import { renderChart } from '../notation/renderChart'

export interface ChordChartProps {
  chart: Chart | null
}

const FALLBACK_WIDTH = 800

export default function ChordChart({ chart }: ChordChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [fontsReady, setFontsReady] = useState(false)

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
    renderChart(el, chart, width)
  }, [chart, width, fontsReady])

  return (
    <section className="chart-panel" aria-label="Chord chart">
      {!chart && <p className="chart-empty">Loading chart…</p>}
      <div ref={containerRef} className="chord-chart" data-testid="chord-chart" />
    </section>
  )
}
