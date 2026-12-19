import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { ChordType } from '../api'
import type { SpotRegion } from '../notation/renderChart'
import { CHORD_BEATS, START, chordAt, type Form } from '../tune/edit'
import ChartSpots from './ChartSpots'

const types: ChordType[] = [
  { quality: 'maj', suffixes: [''], notes: [0, 4, 7] },
  { quality: '7', suffixes: ['7'], notes: [0, 4, 7, 10] },
  { quality: 'm7', suffixes: ['m7'], notes: [0, 3, 7, 10] },
]

const form: Form = {
  bars: [
    [{ symbol: 'F7', beats: 4 }],
    [
      { symbol: 'Cm7', beats: 2 },
      { symbol: 'F7', beats: 2 },
    ],
    [{ symbol: null, beats: 4 }],
    [{ symbol: 'Bb7', beats: 4 }],
  ],
  sections: [],
}

/** Two bars per line. */
const regions: SpotRegion[] = form.bars.flatMap((_, bar) =>
  CHORD_BEATS.map((beat) => ({
    bar,
    beat,
    left: (bar % 2) * 100 + beat * 25,
    top: Math.floor(bar / 2) * 120,
    width: 50,
    height: 80,
  })),
)

const onChange = vi.fn()

function Editor() {
  const [current, setCurrent] = useState(form)
  const [selected, setSelected] = useState(START)
  return (
    <ChartSpots
      form={current}
      regions={regions}
      types={types}
      selected={selected}
      onSelect={setSelected}
      onChange={(next) => {
        onChange(next)
        setCurrent(next)
      }}
    />
  )
}

const setup = () => {
  onChange.mockClear()
  render(<Editor />)
  return userEvent.setup()
}
const spot = (name: string) => screen.getByRole('button', { name })
const latest = () => onChange.mock.lastCall![0] as Form

describe('ChartSpots', () => {
  it('has a labeled button for beats 1 and 3 of every bar', () => {
    setup()
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Bar 1, beat 1: F7',
      'Bar 1, beat 3: blank',
      'Bar 2, beat 1: Cm7',
      'Bar 2, beat 3: F7',
      'Bar 3, beat 1: blank',
      'Bar 3, beat 3: blank',
      'Bar 4, beat 1: Bb7',
      'Bar 4, beat 3: blank',
    ])
  })

  it('opens a box with the chord selected, and writes what is typed on Enter', async () => {
    const user = setup()
    await user.click(spot('Bar 1, beat 1: F7'))
    const box = screen.getByRole('textbox', { name: 'Chord for bar 1, beat 1' })
    expect(box).toHaveFocus()
    expect(box).toHaveValue('F7')
    await user.keyboard('bbm7{Enter}') // replaces the selected text
    expect(chordAt(latest(), { bar: 0, beat: 0 })).toBe('Bbm7')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(spot('Bar 1, beat 1: Bbm7')).toHaveFocus()
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('cancels on Escape', async () => {
    const user = setup()
    await user.click(spot('Bar 1, beat 1: F7'))
    await user.keyboard('C7{Escape}')
    expect(onChange).not.toHaveBeenCalled()
    expect(spot('Bar 1, beat 1: F7')).toHaveFocus()
  })

  it('writes the chord and opens the next box on Tab, or the one before on Shift+Tab', async () => {
    const user = setup()
    await user.click(spot('Bar 1, beat 1: F7'))
    await user.keyboard('C7{Tab}')
    expect(screen.getByRole('textbox', { name: 'Chord for bar 1, beat 3' })).toHaveFocus()
    await user.keyboard('D7{Tab}')
    expect(screen.getByRole('textbox', { name: 'Chord for bar 2, beat 1' })).toHaveValue('Cm7')
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(screen.getByRole('textbox', { name: 'Chord for bar 1, beat 3' })).toHaveValue('D7')
    expect(latest().bars[0]).toEqual([
      { symbol: 'C7', beats: 2 },
      { symbol: 'D7', beats: 2 },
    ])
  })

  it('closes the box on Tab at the end of the form', async () => {
    const user = setup()
    await user.click(spot('Bar 4, beat 3: blank'))
    await user.keyboard('C{Tab}')
    expect(spot('Bar 4, beat 3: C')).toHaveFocus()
  })

  it.each(['{Enter}', '{Tab}'])('shows an error for an unknown chord on %s, keeping the old one', async (key) => {
    const user = setup()
    await user.click(spot('Bar 2, beat 1: Cm7'))
    await user.keyboard(`Cfoo${key}`)
    const box = screen.getByRole('textbox', { name: 'Chord for bar 2, beat 1' })
    expect(box).toHaveFocus()
    expect(box).toBeInvalid()
    expect(box).toHaveAccessibleDescription(/“Cfoo” isn't a chord/)
    expect(screen.getByRole('alert')).toHaveTextContent("“Cfoo” isn't a chord the app knows, so the old one stays.")
    expect(onChange).not.toHaveBeenCalled()
    await user.clear(box)
    await user.keyboard('C7{Enter}')
    expect(screen.getByRole('alert')).toBeEmptyDOMElement()
    expect(spot('Bar 2, beat 1: C7')).toBeInTheDocument()
  })

  it('clears a chord when the box is left empty', async () => {
    const user = setup()
    await user.click(spot('Bar 2, beat 3: F7'))
    await user.keyboard('{Backspace}{Enter}')
    expect(latest().bars[1]).toEqual([{ symbol: 'Cm7', beats: 4 }])
  })

  it('writes the chord when focus moves elsewhere', async () => {
    const user = setup()
    await user.click(spot('Bar 1, beat 1: F7'))
    await user.keyboard('C7')
    await user.click(document.body)
    expect(spot('Bar 1, beat 1: C7')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('opens another spot with one click while a box is open', async () => {
    const user = setup()
    await user.click(spot('Bar 1, beat 1: F7'))
    await user.keyboard('C7')
    await user.click(spot('Bar 4, beat 1: Bb7'))
    expect(screen.getByRole('textbox', { name: 'Chord for bar 4, beat 1' })).toHaveFocus()
    expect(spot('Bar 1, beat 1: C7')).toBeInTheDocument()
  })

  it('does not report a change when the chord stays the same', async () => {
    const user = setup()
    await user.click(spot('Bar 1, beat 1: F7'))
    await user.keyboard('{Enter}')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('is one Tab stop, with the arrow keys moving between spots', async () => {
    const user = setup()
    await user.tab()
    expect(spot('Bar 1, beat 1: F7')).toHaveFocus()
    await user.keyboard('{ArrowLeft}') // nothing before it
    expect(spot('Bar 1, beat 1: F7')).toHaveFocus()
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowDown}')
    expect(spot('Bar 4, beat 1: Bb7')).toHaveFocus()
    await user.keyboard('{ArrowLeft}{ArrowUp}')
    expect(spot('Bar 1, beat 3: blank')).toHaveFocus()
    await user.tab()
    expect(document.body).toHaveFocus()
    await user.tab({ shift: true })
    expect(spot('Bar 1, beat 3: blank')).toHaveFocus() // comes back to the same spot
  })

  it('marks both halves of the selected bar', async () => {
    const user = setup()
    const marked = () => screen.getAllByRole('button').filter((b) => b.classList.contains('selected'))
    expect(marked()).toEqual([spot('Bar 1, beat 1: F7'), spot('Bar 1, beat 3: blank')])
    await user.click(spot('Bar 3, beat 3: blank'))
    await user.keyboard('{Escape}')
    expect(marked()).toEqual([spot('Bar 3, beat 1: blank'), spot('Bar 3, beat 3: blank')])
  })

  it('drops an error once the chart has been edited', async () => {
    const user = setup()
    await user.click(spot('Bar 1, beat 1: F7'))
    await user.keyboard('nope')
    await user.click(document.body)
    expect(screen.getByRole('alert')).toHaveTextContent('“nope”')
    act(() => spot('Bar 4, beat 1: Bb7').focus())
    await user.keyboard('{Delete}')
    expect(screen.getByRole('alert')).toBeEmptyDOMElement()
  })

  it('clears the focused spot with Delete or Backspace', async () => {
    const user = setup()
    act(() => spot('Bar 4, beat 1: Bb7').focus())
    await user.keyboard('{Delete}')
    expect(spot('Bar 4, beat 1: blank')).toHaveFocus()
    expect(chordAt(latest(), { bar: 3, beat: 0 })).toBeNull()
  })
})
