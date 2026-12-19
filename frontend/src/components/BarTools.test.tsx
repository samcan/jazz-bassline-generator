import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { MAX_BARS, sectionAt, type Form } from '../tune/edit'
import BarTools from './BarTools'

const form = (bars: number, sections: Form['sections'] = []): Form => ({
  bars: Array.from({ length: bars }, () => [{ symbol: 'F7', beats: 4 }]),
  sections,
})

function setup(initial: Form, bar = 0) {
  const onChange = vi.fn()
  function Tools() {
    const [state, setState] = useState({ form: initial, bar })
    return (
      <>
        <BarTools
          form={state.form}
          bar={state.bar}
          onChange={(next, nextBar) => {
            onChange(next, nextBar)
            setState({ form: next, bar: nextBar })
          }}
        />
        <button type="button" onClick={() => setState((s) => ({ ...s, bar: s.bar + 1 }))}>
          Next bar
        </button>
      </>
    )
  }
  render(<Tools />)
  return onChange
}
const button = (name: string) => screen.getByRole('button', { name })
const box = () => screen.getByRole('textbox', { name: 'Section' })

describe('BarTools', () => {
  it('adds a bar before or after the selected one and selects it', async () => {
    const onChange = setup(form(4), 1)
    await userEvent.click(button('Add before'))
    expect(onChange.mock.lastCall![1]).toBe(1)
    expect(onChange.mock.lastCall![0].bars[1]).toEqual([{ symbol: null, beats: 4 }])
    await userEvent.click(button('Add after'))
    expect(onChange.mock.lastCall![1]).toBe(2)
    expect(screen.getByRole('status')).toHaveTextContent('Bar 3 of 6')
  })

  it('deletes the selected bar, but never the only one', async () => {
    const onChange = setup(form(2), 1)
    await userEvent.click(button('Delete bar'))
    expect(screen.getByRole('status')).toHaveTextContent('Bar 1 of 1')
    expect(button('Delete bar')).toHaveAttribute('aria-disabled', 'true')
    expect(button('Delete bar')).toHaveFocus()
    await userEvent.click(button('Delete bar'))
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('stops adding at the longest length', async () => {
    const onChange = setup(form(MAX_BARS - 1))
    await userEvent.click(button('Add after'))
    expect(screen.getByRole('status')).toHaveTextContent('Bar 2 of 64 (the most)')
    await userEvent.click(button('Add after'))
    await userEvent.click(button('Add before'))
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('shows the letter of the section that starts on the bar, and changes it on Enter', async () => {
    const onChange = setup(form(4, [{ label: 'A', start_bar: 0 }]))
    expect(box()).toHaveValue('A')
    await userEvent.clear(box())
    await userEvent.type(box(), 'b{Enter}')
    expect(box()).toHaveValue('B')
    expect(sectionAt(onChange.mock.lastCall![0], 0)).toBe('B')
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('writes the letter on the bar it was typed for when focus moves on', async () => {
    const onChange = setup(form(4))
    await userEvent.type(box(), 'C')
    await userEvent.click(button('Next bar'))
    expect(onChange.mock.lastCall![0].sections).toEqual([{ label: 'C', start_bar: 0 }])
    expect(box()).toHaveValue('')
  })

  it('removes a letter when the box is emptied, and cancels on Escape', async () => {
    const onChange = setup(form(4, [{ label: 'A', start_bar: 0 }]))
    await userEvent.type(box(), 'X{Escape}')
    expect(box()).toHaveValue('A')
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.clear(box())
    await userEvent.tab()
    expect(onChange.mock.lastCall![0].sections).toEqual([])
  })
})
