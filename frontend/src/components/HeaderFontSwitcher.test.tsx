import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { HEADER_FONTS, headerFont } from '../headerFonts'
import HeaderFontSwitcher from './HeaderFontSwitcher'

describe('HEADER_FONTS', () => {
  it('lists Original and the five trial fonts', () => {
    expect(HEADER_FONTS.map((f) => f.name)).toEqual([
      'Original',
      'Limelight',
      'Fascinate Inline',
      'Notable',
      'Plaster',
      'Megrim',
    ])
  })

  it('leaves Original without a font family, so the page serif applies', () => {
    expect(headerFont('original').family).toBeUndefined()
  })

  it('falls back to Original for an unknown id', () => {
    expect(headerFont('nope').id).toBe('original')
  })
})

describe('HeaderFontSwitcher', () => {
  it('shows every font and the current choice', () => {
    render(<HeaderFontSwitcher value="megrim" onChange={() => {}} />)
    const select = screen.getByLabelText('Header font')
    expect(select).toHaveValue('megrim')
    expect(screen.getAllByRole('option')).toHaveLength(6)
  })

  it('reports the chosen font', async () => {
    const onChange = vi.fn()
    render(<HeaderFontSwitcher value="original" onChange={onChange} />)
    await userEvent.selectOptions(screen.getByLabelText('Header font'), 'Plaster')
    expect(onChange).toHaveBeenCalledWith('plaster')
  })
})
