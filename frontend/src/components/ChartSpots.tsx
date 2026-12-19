import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { ChordType } from '../api'
import type { SpotRegion } from '../notation/renderChart'
import { chordAt, moveSpot, setChord, type Form, type Spot } from '../tune/edit'
import { readSymbol } from '../tune/symbols'

export interface ChartSpotsProps {
  form: Form
  /** Where each spot is on the drawn chart. */
  regions: SpotRegion[]
  types: ChordType[]
  /** The spot last chosen. Its bar is marked, for the bar tools. */
  selected: Spot
  onSelect: (spot: Spot) => void
  /** Move the keyboard focus to the selected spot when editing starts. */
  autoFocus?: boolean
  onChange: (form: Form) => void
}

const spotKey = ({ bar, beat }: Spot) => `${bar}:${beat}`
const same = (a: Spot, b: Spot) => a.bar === b.bar && a.beat === b.beat
const place = ({ left, top, width, height }: SpotRegion): CSSProperties => ({ left, top, width, height })

/** Where a box `width` wide goes: at the spot, or further left if it would stick out of the chart. */
const boxLeft = (regions: SpotRegion[], region: SpotRegion, width: string) => {
  const right = Math.max(...regions.map((r) => r.left + r.width))
  return `min(${region.left}px, calc(${right}px - ${width}))`
}

/** The spot on the line above or below that is nearest to this one. */
function spotOnLine(regions: SpotRegion[], from: SpotRegion, direction: 1 | -1): Spot | null {
  const beyond = regions.filter((r) => (r.top - from.top) * direction > 0)
  const nearest = (a: SpotRegion, b: SpotRegion) =>
    Math.abs(a.top - from.top) - Math.abs(b.top - from.top) ||
    Math.abs(a.left - from.left) - Math.abs(b.left - from.left)
  return beyond.reduce<SpotRegion | null>((best, r) => (best && nearest(best, r) <= 0 ? best : r), null)
}

/**
 * The places on the chart that can have a chord, drawn over it while editing.
 * Each is a button that opens a text box. They are one stop for the Tab key;
 * the arrow keys move between them.
 */
export default function ChartSpots({
  form,
  regions,
  types,
  selected,
  onSelect,
  autoFocus = false,
  onChange,
}: ChartSpotsProps) {
  const [open, setOpen] = useState(false)
  const [lastError, setError] = useState<{ form: Form; spot: Spot; message: string } | null>(null)
  // An error is about the form as it was; once that has been edited, it's out of date.
  const error = lastError?.form === form ? lastError : null
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const focusNext = useRef(autoFocus)
  const current = regions.find((r) => same(r, selected)) ?? regions[0]

  // After the box closes or an arrow key moves, focus the spot once it's drawn.
  useEffect(() => {
    const button = buttons.current.get(spotKey(selected))
    if (!focusNext.current || open || !button) return
    focusNext.current = false
    button.focus()
  }, [selected, open, regions])

  const focusSpot = (spot: Spot) => {
    focusNext.current = true
    onSelect({ bar: spot.bar, beat: spot.beat })
    setOpen(false)
  }

  const openBox = (spot: Spot) => {
    onSelect({ bar: spot.bar, beat: spot.beat })
    setError(null)
    setOpen(true)
  }

  const write = (spot: Spot, symbol: string | null) => {
    const edited = setChord(form, spot, symbol)
    if (edited !== form) onChange(edited)
  }

  /** Write what was typed. If it isn't a chord, say so and return false. */
  const enter = (spot: Spot, text: string): boolean => {
    const symbol = text.trim() ? readSymbol(text, types) : null
    if (text.trim() && !symbol) {
      setError({ form, spot, message: `“${text.trim()}” isn't a chord the app knows, so the old one stays.` })
      return false
    }
    setError(null)
    write(spot, symbol)
    return true
  }

  const onSpotKey = (e: KeyboardEvent, region: SpotRegion) => {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      write(region, null)
      return
    }
    const moves: Record<string, () => Spot | null> = {
      ArrowLeft: () => moveSpot(form, region, -1),
      ArrowRight: () => moveSpot(form, region, 1),
      ArrowUp: () => spotOnLine(regions, region, -1),
      ArrowDown: () => spotOnLine(regions, region, 1),
    }
    const move = moves[e.key]
    if (!move) return
    e.preventDefault()
    const next = move()
    if (next) focusSpot(next)
  }

  const errorRegion = error && regions.find((r) => same(r, error.spot))

  return (
    <div className="chart-spots" role="group" aria-label="Chords">
      {regions.map((region) =>
        open && same(region, selected) ? (
          <ChordBox
            key={spotKey(region)}
            region={region}
            left={boxLeft(regions, region, '7.5rem')}
            symbol={chordAt(form, region)}
            invalid={error !== null && same(error.spot, region)}
            onEnter={(text) => enter(region, text) && focusSpot(region)}
            onTab={(text, step) => {
              if (!enter(region, text)) return
              const next = moveSpot(form, region, step)
              if (next) openBox(next)
              else focusSpot(region)
            }}
            onCancel={() => {
              setError(null)
              focusSpot(region)
            }}
            onLeave={(text) => {
              enter(region, text)
              setOpen(false)
            }}
          />
        ) : (
          <button
            key={spotKey(region)}
            ref={(el) => {
              if (el) buttons.current.set(spotKey(region), el)
              else buttons.current.delete(spotKey(region))
            }}
            type="button"
            className={region.bar === selected.bar ? 'chart-spot selected' : 'chart-spot'}
            style={place(region)}
            tabIndex={region === current ? 0 : -1}
            aria-label={`Bar ${region.bar + 1}, beat ${region.beat + 1}: ${chordAt(form, region) ?? 'blank'}`}
            onFocus={() => onSelect({ bar: region.bar, beat: region.beat })}
            onClick={() => openBox(region)}
            onKeyDown={(e) => onSpotKey(e, region)}
          />
        ),
      )}
      <p
        id="chord-error"
        className="chord-error"
        role="alert"
        style={errorRegion ? { left: boxLeft(regions, errorRegion, '14rem'), top: errorRegion.top + 40 } : undefined}
      >
        {error?.message}
      </p>
    </div>
  )
}

interface ChordBoxProps {
  region: SpotRegion
  left: string
  symbol: string | null
  invalid: boolean
  onEnter: (text: string) => void
  onTab: (text: string, step: 1 | -1) => void
  onCancel: () => void
  onLeave: (text: string) => void
}

/** The text box for one chord. */
function ChordBox({ region, left, symbol, invalid, onEnter, onTab, onCancel, onLeave }: ChordBoxProps) {
  const [text, setText] = useState(symbol ?? '')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])

  return (
    <input
      ref={input}
      type="text"
      className="chord-box"
      style={{ left, top: region.top }}
      aria-label={`Chord for bar ${region.bar + 1}, beat ${region.beat + 1}`}
      aria-invalid={invalid}
      aria-describedby={invalid ? 'chord-error' : undefined}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      enterKeyHint="done"
      maxLength={20}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onEnter(text)
        else if (e.key === 'Escape') onCancel()
        else if (e.key === 'Tab') onTab(text, e.shiftKey ? -1 : 1)
        else return
        e.preventDefault()
      }}
      onBlur={() => onLeave(text)}
    />
  )
}
