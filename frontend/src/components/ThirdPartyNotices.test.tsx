import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { NoticesFile } from '../thirdPartyNotices'
import ThirdPartyNotices from './ThirdPartyNotices'

const notices: NoticesFile = {
  packages: [
    { name: 'react', version: '19.3.1', license: 'MIT', licenseText: 'MIT License\n\nCopyright (c) Meta' },
    { name: 'no-file', version: '1.0.0', license: 'ISC', licenseText: null },
  ],
  samples: [
    {
      library: 'Drum Library',
      authors: 'Drum Co and Someone',
      license: 'CC0 1.0 Universal',
      folder: 'drums',
      licenseText: 'Creative Commons Legal Code\n\nCC0 1.0 Universal (drums)',
    },
    {
      library: 'Bass Library',
      authors: 'Bass Co',
      license: 'CC0 1.0 Universal',
      folder: 'bass',
      licenseText: 'Creative Commons Legal Code\n\nCC0 1.0 Universal (bass)',
    },
  ],
}

function setup(load = vi.fn(async () => notices)) {
  render(<ThirdPartyNotices load={load} />)
  const link = screen.getByRole('button', { name: 'Third-party notices' })
  // The dialog is closed, so it is hidden from the accessibility tree.
  const dialog = screen.getByRole('dialog', { hidden: true }) as HTMLDialogElement
  return { load, link, dialog, user: userEvent.setup() }
}

describe('ThirdPartyNotices', () => {
  it('starts closed and loads nothing', () => {
    const { load, dialog } = setup()
    expect(dialog.open).toBe(false)
    expect(load).not.toHaveBeenCalled()
  })

  it('opens from the link and lists each package with its license', async () => {
    const { link, dialog, user } = setup()
    await user.click(link)

    expect(dialog.open).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Third-party notices' })).toBe(dialog)
    expect(await screen.findByRole('heading', { name: 'react 19.3.1' })).toBeInTheDocument()
    expect(screen.getByText('License: MIT')).toBeInTheDocument()
    expect(screen.getByText(/Copyright \(c\) Meta/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'no-file 1.0.0' })).toBeInTheDocument()
    expect(screen.getByText("This package doesn't include a license file.")).toBeInTheDocument()
  })

  it('lists the instrument sample libraries in their own section, after the packages', async () => {
    const { link, user } = setup()
    await user.click(link)
    const section = await screen.findByRole('region', { name: 'Instrument samples' })
    const libraries = within(section).getAllByRole('heading', { level: 4 })
    expect(libraries.map((h) => h.textContent)).toEqual(['Drum Library', 'Bass Library'])
    expect(within(section).getByText('By Drum Co and Someone')).toBeInTheDocument()
    expect(within(section).getAllByText('License: CC0 1.0 Universal')).toHaveLength(2)
    expect(within(section).getByText(/CC0 1\.0 Universal \(bass\)/)).toBeInTheDocument()
    expect(within(section).queryByRole('heading', { name: 'react 19.3.1' })).not.toBeInTheDocument()
    const react = screen.getByRole('heading', { name: 'react 19.3.1' })
    expect(react.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('leaves out the samples section when there are no sample libraries', async () => {
    const { link, user } = setup(vi.fn(async () => ({ ...notices, samples: [] })))
    await user.click(link)
    await screen.findByRole('heading', { name: 'react 19.3.1' })
    expect(screen.queryByRole('region', { name: 'Instrument samples' })).not.toBeInTheDocument()
  })

  it('moves focus into the dialog, and back to the link when closed with ×', async () => {
    const { link, dialog, user } = setup()
    await user.click(link)
    const close = screen.getByRole('button', { name: 'Close' })
    expect(close).toHaveFocus()

    await user.click(close)
    expect(dialog.open).toBe(false)
    expect(link).toHaveFocus()
  })

  it('lets the keyboard reach the scrolling body, after the close button', async () => {
    const { link, user } = setup()
    await user.click(link)
    const body = screen.getByRole('region', { name: 'License notices' })
    expect(body).toHaveAttribute('tabindex', '0')
    expect(body).toHaveClass('notices-body')
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    await user.tab()
    expect(body).toHaveFocus()
  })

  it('closes with Escape', async () => {
    const { link, dialog, user } = setup()
    await user.click(link)
    await user.keyboard('{Escape}')
    expect(dialog.open).toBe(false)
  })

  it('shows a message while loading', async () => {
    const { link, user } = setup(vi.fn(() => new Promise<NoticesFile>(() => {})))
    await user.click(link)
    expect(screen.getByRole('status')).toHaveTextContent('Loading notices…')
  })

  it('shows an error if loading fails, and tries again when reopened', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('HTTP 404')).mockResolvedValueOnce(notices)
    const { link, user } = setup(load)
    await user.click(link)
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the notices. (HTTP 404)")

    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(link)
    expect(await screen.findByRole('heading', { name: 'react 19.3.1' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('downloads the notices only once', async () => {
    const { load, link, user } = setup()
    await user.click(link)
    await screen.findByRole('heading', { name: 'react 19.3.1' })
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(link)
    expect(screen.getByRole('heading', { name: 'react 19.3.1' })).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(1)
  })
})
