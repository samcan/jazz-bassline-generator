import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import IconButton from './IconButton'
import { ICONS, type IconName } from './icons'

describe('IconButton', () => {
  it('is named by its label, not by the icon or the tooltip', async () => {
    const onClick = vi.fn()
    render(<IconButton icon="save" label="Save" className="chart-button" onClick={onClick} />)
    const button = screen.getByRole('button', { name: 'Save' })
    expect(button).toHaveClass('icon-button', 'chart-button')
    expect(button).toHaveAttribute('type', 'button')
    await userEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it.each(Object.keys(ICONS) as IconName[])('draws the %s icon from the package, unchanged', (icon) => {
    const { container } = render(<IconButton icon={icon} label="Name" />)
    expect(ICONS[icon]).toMatch(/^<svg /)
    expect(container.querySelector('.icon path')?.getAttribute('d')).toBe(/ d="([^"]+)"/.exec(ICONS[icon])![1])
  })

  it('hides its tooltip with Escape, until the pointer or the focus leaves', async () => {
    render(<IconButton icon="undo" label="Undo" />)
    const button = screen.getByRole('button', { name: 'Undo' })
    const tooltip = () => screen.queryByText('Undo')
    expect(tooltip()).toHaveAttribute('aria-hidden', 'true')
    await userEvent.hover(button)
    await userEvent.keyboard('{Escape}')
    expect(tooltip()).not.toBeInTheDocument()
    await userEvent.unhover(button)
    expect(tooltip()).toBeInTheDocument()
    await userEvent.tab()
    await userEvent.keyboard('{Escape}')
    expect(tooltip()).not.toBeInTheDocument()
    fireEvent.blur(button)
    expect(tooltip()).toBeInTheDocument()
  })
})
