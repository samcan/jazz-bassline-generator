import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import * as api from './api'
import type { AudioEngine, PlayOptions, SoundStatus } from './audio/engine'

vi.mock('tone', () => import('./test/toneMock'))
vi.mock('./api', async (orig) => ({
  ...(await orig<typeof import('./api')>()),
  fetchPresets: vi.fn(),
  fetchChart: vi.fn(),
  fetchChordTypes: vi.fn(),
  fetchHealth: vi.fn(),
}))
const spotsOf = (chart: api.Chart) =>
  chart.bars.flatMap((_, bar) =>
    [0, 2].map((beat) => ({ bar, beat, left: 100 * bar + 25 * beat, top: 0, width: 50, height: 70 })),
  )
const slashEl = document.createElementNS('http://www.w3.org/2000/svg', 'g')
slashEl.scrollIntoView = () => {}
vi.mock('./notation/renderChart', () => ({
  renderChart: vi.fn((_container: HTMLElement, chart: api.Chart) => ({
    beats: new Map([['2:1', slashEl]]),
    spots: spotsOf(chart),
    lineOfBar: [0, 0, 0],
    height: 100,
  })),
  slashKey: (bar: number, beat: number) => `${bar}:${beat}`,
}))

const presets = [
  { id: 'blues-f', name: 'Blues', default_key: 'F', bars_count: 12 },
  { id: 'rhythm-bb', name: 'Rhythm Changes', default_key: 'Bb', bars_count: 32 },
]

const chordTypes = [
  { quality: 'maj', suffixes: [''], notes: [0, 4, 7] },
  { quality: '7', suffixes: ['7'], notes: [0, 4, 7, 10] },
  { quality: '9', suffixes: ['9'], notes: [0, 4, 7, 10, 2] },
]

const SAMPLED: SoundStatus = { bass: 'samples', drums: 'samples', format: 'mp3', errors: [] }

function fakeEngine(preload: () => Promise<SoundStatus> = async () => SAMPLED) {
  const engine = {
    playing: false,
    preload: vi.fn(preload),
    play: vi.fn(async (_opts: PlayOptions) => {
      engine.playing = true
    }),
    stop: vi.fn(() => {
      engine.playing = false
    }),
    setTempo: vi.fn(),
    setVolume: vi.fn(),
    setMute: vi.fn(),
  }
  return engine
}

const chartFor = (presetId: string, key: string) => ({
  preset_id: presetId,
  key,
  sections: [{ label: '', start_bar: 0 }],
  bars: [[{ symbol: `${key}7`, beats: 4 }]],
})

beforeEach(() => {
  localStorage.clear()
  vi.mocked(api.fetchPresets).mockReset()
  vi.mocked(api.fetchPresets).mockResolvedValue(presets)
  vi.mocked(api.fetchHealth).mockReset()
  vi.mocked(api.fetchHealth).mockResolvedValue(true)
  vi.mocked(api.fetchChordTypes).mockReset()
  vi.mocked(api.fetchChordTypes).mockResolvedValue(chordTypes)
  vi.mocked(api.fetchChart).mockReset()
  vi.mocked(api.fetchChart).mockImplementation(async (p, k) => chartFor(p, k))
})

describe('App', () => {
  it('renders the title', () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    expect(screen.getByRole('heading', { name: /jazz bassline generator/i })).toBeInTheDocument()
  })

  it('has a third-party notices link in the footer', () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    const footer = screen.getByRole('contentinfo')
    expect(within(footer).getByRole('button', { name: 'Third-party notices' })).toBeInTheDocument()
  })

  it('has a source link in the footer that opens in a new tab', () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    const footer = screen.getByRole('contentinfo')
    const link = within(footer).getByRole('link', { name: 'Source (opens in a new tab)' })
    expect(link).toHaveTextContent('Source')
    expect(link).toHaveAttribute('href', 'https://github.com/samcan/jazz-bassline-generator')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('separates the footer links with a music note that screen readers skip', () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    const separator = within(screen.getByRole('contentinfo')).getByText('♪')
    expect(separator).toHaveAttribute('aria-hidden', 'true')
    expect(separator.previousElementSibling).toHaveTextContent('Third-party notices')
    expect(separator.nextElementSibling).toHaveTextContent('Source')
  })

  it('starts at 120 BPM', () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    expect(screen.getByText('120 BPM')).toBeInTheDocument()
  })

  it('loads presets and selects the first with its default key', async () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    await waitFor(() => expect(screen.getByLabelText('Tune')).toHaveValue('blues-f'))
    expect(screen.getByLabelText('Key')).toHaveValue('F')
  })

  it('plays with the current settings and stops', async () => {
    const engine = fakeEngine()
    render(<App engine={engine as unknown as AudioEngine} />)
    await waitFor(() => expect(screen.getByLabelText('Tune')).toHaveValue('blues-f'))
    await userEvent.selectOptions(screen.getByLabelText('Key'), 'Bb')
    await userEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(engine.play).toHaveBeenCalledWith(
      expect.objectContaining({ presetId: 'blues-f', key: 'Bb', tempo: 120, choruses: 3, loop: false }),
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Stop' }))
    expect(engine.stop).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
  })

  it('passes mixer changes to the engine', async () => {
    const engine = fakeEngine()
    render(<App engine={engine as unknown as AudioEngine} />)
    await userEvent.click(screen.getByRole('button', { name: 'Mute drums' }))
    expect(engine.setMute).toHaveBeenCalledWith('drums', true)
  })

  it('stops playback when the key changes', async () => {
    const engine = fakeEngine()
    render(<App engine={engine as unknown as AudioEngine} />)
    await waitFor(() => expect(screen.getByLabelText('Tune')).toHaveValue('blues-f'))
    await userEvent.click(screen.getByRole('button', { name: 'Play' }))
    await screen.findByRole('button', { name: 'Stop' })
    engine.stop.mockClear()
    await userEvent.selectOptions(screen.getByLabelText('Key'), 'G')
    expect(engine.stop).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
  })

  it('shows an error when presets fail to load', async () => {
    vi.mocked(api.fetchPresets).mockRejectedValue(new Error('down'))
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't load the tunes. Reload the page to try again. (down)",
    )
  })

  it('shows an error when playback fails', async () => {
    const engine = fakeEngine()
    engine.play.mockRejectedValueOnce(new Error('API error 500'))
    render(<App engine={engine as unknown as AudioEngine} />)
    await waitFor(() => expect(screen.getByLabelText('Tune')).toHaveValue('blues-f'))
    await userEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('API error 500')
  })

  it('loads the chord chart for the selected tune and key', async () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    await waitFor(() => expect(api.fetchChart).toHaveBeenCalledWith('blues-f', 'F'))
    expect(screen.getByRole('region', { name: 'Chord chart' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(/loading chart/i)).not.toBeInTheDocument())
  })

  it('puts the chord chart inside the panel, below the controls, and the samples status below it', async () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    const chart = screen.getByRole('region', { name: 'Chord chart' })
    const panel = chart.closest('.panel')
    expect(panel).not.toBeNull()
    const tune = screen.getByLabelText('Tune')
    expect(panel).toContainElement(tune)
    expect(tune.compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // The samples status line comes after the panel, below the chart.
    const status = screen.getByRole('status', { name: 'Sounds' })
    expect(panel).not.toContainElement(status)
    expect(chart.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await waitFor(() => expect(api.fetchChart).toHaveBeenCalled())
  })

  it('re-fetches the chart when the key or tune changes', async () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    await waitFor(() => expect(api.fetchChart).toHaveBeenCalledWith('blues-f', 'F'))
    await userEvent.selectOptions(screen.getByLabelText('Key'), 'D')
    await waitFor(() => expect(api.fetchChart).toHaveBeenCalledWith('blues-f', 'D'))
    await userEvent.selectOptions(screen.getByLabelText('Tune'), 'rhythm-bb')
    await waitFor(() => expect(api.fetchChart).toHaveBeenCalledWith('rhythm-bb', 'Bb'))
  })

  it('shows an error if the chart fails to load', async () => {
    vi.mocked(api.fetchChart).mockRejectedValue(new Error('API error 500'))
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/chord chart/)
  })

  it('passes the playing position from the engine to the chart', async () => {
    const engine = fakeEngine()
    render(<App engine={engine as unknown as AudioEngine} />)
    await waitFor(() => expect(api.fetchChart).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByText(/loading chart/i)).not.toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Play' }))
    const opts = engine.play.mock.calls[0][0]
    act(() => opts.onPosition?.({ bar: 2, beat: 1 }))
    expect(slashEl.classList.contains('current')).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(slashEl.classList.contains('current')).toBe(false)
  })
})

describe('editing the chart', () => {
  const twoBars = (presetId: string, key: string) => ({
    ...chartFor(presetId, key),
    bars: [[{ symbol: `${key}7`, beats: 4 }], [{ symbol: 'C7', beats: 4 }]],
  })
  const tune = () => screen.getByLabelText('Tune')
  const button = (name: string) => screen.getByRole('button', { name })

  beforeEach(() => {
    vi.mocked(api.fetchChart).mockImplementation(async (p, k) => twoBars(p, k))
  })

  async function setup() {
    const engine = fakeEngine()
    render(<App engine={engine as unknown as AudioEngine} />)
    await waitFor(() => expect(button('Edit chart')).toBeEnabled())
    return engine
  }

  async function write(bar: number, beat: number, text: string) {
    await userEvent.click(screen.getByRole('button', { name: new RegExp(`^Bar ${bar}, beat ${beat}:`) }))
    const box = screen.getByRole('textbox', { name: /^Chord for/ })
    await userEvent.clear(box)
    await userEvent.type(box, `${text}{Enter}`)
  }

  it('shows the spots only while editing', async () => {
    await setup()
    expect(screen.queryByRole('group', { name: 'Chords' })).not.toBeInTheDocument()
    await userEvent.click(button('Edit chart'))
    expect(screen.getByRole('group', { name: 'Chords' })).toBeInTheDocument()
    await userEvent.click(button('Done'))
    expect(screen.queryByRole('group', { name: 'Chords' })).not.toBeInTheDocument()
    expect(tune()).toHaveValue('blues-f') // nothing was edited
  })

  it('makes a custom tune at the first edit and plays its chords', async () => {
    const engine = await setup()
    await userEvent.click(button('Edit chart'))
    await write(1, 3, 'd9')
    expect(tune()).toHaveValue('custom')
    expect(screen.getByRole('option', { name: 'My Blues (2 bars, not saved)' })).toBeInTheDocument()
    await userEvent.click(button('Play'))
    const [opts] = engine.play.mock.calls[0]
    expect(opts).toMatchObject({ presetId: 'custom', key: 'F' })
    expect(opts.bars).toEqual([
      [
        { symbol: 'F7', beats: 2 },
        { symbol: 'D9', beats: 2 },
      ],
      [{ symbol: 'C7', beats: 4 }],
    ])
    expect(screen.queryByRole('group', { name: 'Chords' })).not.toBeInTheDocument() // Play ends editing
  })

  it('copies a preset in the key it is shown in, then changes only the key signature', async () => {
    const engine = await setup()
    await userEvent.selectOptions(screen.getByLabelText('Key'), 'Bb')
    await waitFor(() => expect(button('Edit chart')).toBeEnabled())
    await userEvent.click(button('Edit chart'))
    await write(2, 1, 'G7')
    vi.mocked(api.fetchChart).mockClear()
    await userEvent.selectOptions(screen.getByLabelText('Key'), 'D')
    expect(button('Bar 1, beat 1: Bb7')).toBeInTheDocument() // still editing, not transposed
    await userEvent.click(button('Play'))
    expect(engine.play.mock.calls[0][0]).toMatchObject({
      key: 'D',
      bars: [[{ symbol: 'Bb7', beats: 4 }], [{ symbol: 'G7', beats: 4 }]],
    })
    expect(api.fetchChart).not.toHaveBeenCalled()
  })

  it('undoes the edits one at a time', async () => {
    await setup()
    await userEvent.click(button('Edit chart'))
    expect(button('Undo')).toHaveAttribute('aria-disabled', 'true')
    await write(1, 1, 'G7')
    await write(2, 1, 'D7')
    await userEvent.click(button('Undo'))
    expect(button('Bar 1, beat 1: G7')).toBeInTheDocument()
    expect(button('Bar 2, beat 1: C7')).toBeInTheDocument()
    await userEvent.click(button('Undo'))
    expect(button('Bar 1, beat 1: F7')).toBeInTheDocument()
    expect(button('Undo')).toHaveAttribute('aria-disabled', 'true')
    expect(button('Undo')).toHaveFocus()
  })

  it('cannot play without a first chord, and says why', async () => {
    await setup()
    await userEvent.click(button('Edit chart'))
    await write(1, 1, ' ')
    expect(button('Play')).toBeDisabled()
    expect(button('Play')).toHaveAccessibleDescription('Bar 1 needs a chord on beat 1 before this can play.')
    await write(1, 1, 'F')
    expect(button('Play')).toBeEnabled()
  })

  it('stops playback when editing starts', async () => {
    const engine = await setup()
    await userEvent.click(button('Play'))
    await screen.findByRole('button', { name: 'Stop' })
    engine.stop.mockClear()
    await userEvent.click(button('Edit chart'))
    expect(engine.stop).toHaveBeenCalled()
    expect(button('Play')).toBeInTheDocument()
  })

  const bars = () =>
    screen.getAllByRole('button', { name: /, beat 1:/ }).map((b) => b.getAttribute('aria-label')!.split(': ')[1])
  const selectedBar = () => screen.getByRole('status', { name: 'Selected bar' }).textContent

  it('adds and deletes bars around the selected one', async () => {
    const engine = await setup()
    await userEvent.click(button('Edit chart'))
    expect(selectedBar()).toBe('Bar 1 of 2')
    await userEvent.click(button('Add after'))
    expect(bars()).toEqual(['F7', 'blank', 'C7'])
    expect(selectedBar()).toBe('Bar 2 of 3') // the new one
    await userEvent.click(button('Add before'))
    expect(selectedBar()).toBe('Bar 2 of 4')
    await write(4, 1, 'D7')
    expect(selectedBar()).toBe('Bar 4 of 4')
    await userEvent.click(button('Delete bar'))
    expect(selectedBar()).toBe('Bar 3 of 3')
    expect(screen.getByRole('option', { name: 'My Blues (3 bars, not saved)' })).toBeInTheDocument()
    await userEvent.click(button('Play'))
    expect(engine.play.mock.calls[0][0].bars).toEqual(['F7', null, null].map((symbol) => [{ symbol, beats: 4 }]))
  })

  it('keeps a chord typed just before a bar is added', async () => {
    await setup()
    await userEvent.click(button('Edit chart'))
    await userEvent.click(button('Bar 2, beat 1: C7'))
    await userEvent.keyboard('A7')
    await userEvent.click(button('Add after'))
    expect(bars()).toEqual(['F7', 'A7', 'blank'])
  })

  it('undoes bars, and stays on a bar that exists', async () => {
    await setup()
    await userEvent.click(button('Edit chart'))
    await userEvent.click(button('Bar 2, beat 1: C7'))
    await userEvent.click(button('Add after'))
    expect(selectedBar()).toBe('Bar 3 of 3')
    await userEvent.click(button('Undo'))
    expect(bars()).toEqual(['F7', 'C7'])
    expect(selectedBar()).toBe('Bar 2 of 2')
  })

  it('starts a tune from a blank chart', async () => {
    const engine = await setup()
    await userEvent.selectOptions(screen.getByLabelText('Key'), 'Eb')
    await userEvent.click(button('New tune'))
    expect(tune()).toHaveValue('custom')
    expect(screen.getByLabelText('Key')).toHaveValue('Eb')
    expect(bars()).toEqual(Array(12).fill('blank'))
    expect(button('Bar 1, beat 1: blank')).toHaveFocus()
    expect(button('Play')).toBeDisabled()
    await write(1, 1, 'F')
    await userEvent.click(button('Play'))
    expect(engine.play.mock.calls[0][0]).toMatchObject({ presetId: 'custom', key: 'Eb' })
  })

  it("says so when the chord types can't be loaded, and can still play", async () => {
    vi.mocked(api.fetchChordTypes).mockRejectedValue(new api.ApiError(404, 'gone'))
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    expect(await screen.findByRole('alert')).toHaveTextContent("The chart can't be edited")
    expect(button('Edit chart')).toBeDisabled()
    expect(await screen.findByRole('button', { name: 'Play' })).toBeEnabled()
  })
})

describe('my tunes', () => {
  const tune = () => screen.getByLabelText('Tune')
  const button = (name: string) => screen.getByRole('button', { name })
  const options = () =>
    within(tune())
      .getAllByRole('option')
      .map((o) => o.textContent)
  const status = () => screen.getByRole('status', { name: 'Tune status' }).textContent
  const confirm = vi.spyOn(window, 'confirm')

  beforeEach(() => {
    confirm.mockReset()
    confirm.mockReturnValue(true)
  })

  async function setup() {
    const engine = fakeEngine()
    const view = render(<App engine={engine as unknown as AudioEngine} />)
    await waitFor(() => expect(button('Edit chart')).toBeEnabled())
    return { engine, reload: () => (view.unmount(), setup()) }
  }

  async function write(text: string) {
    if (!screen.queryByRole('button', { name: 'Done' })) await userEvent.click(button('Edit chart'))
    await userEvent.click(screen.getByRole('button', { name: /^Bar 1, beat 1:/ }))
    const box = screen.getByRole('textbox', { name: /^Chord for/ })
    await userEvent.clear(box)
    await userEvent.type(box, `${text}{Enter}`)
  }

  /** Press a button that asks for a name, and give one. */
  async function nameIt(opener: string, name: string) {
    await userEvent.click(button(opener))
    const box = screen.getByRole('textbox', { name: 'Name' })
    await userEvent.clear(box)
    await userEvent.type(box, name)
    await userEvent.click(within(screen.getByRole('dialog', { name: /tune/ })).getByRole('button', { name: 'Save' }))
  }

  it('saves an edited preset as a new tune, which survives a reload', async () => {
    const { reload } = await setup()
    expect(status()).toBe('Built-in tune')
    await write('G9')
    expect(status()).toBe('Not saved yet')
    await userEvent.click(screen.getByLabelText('Loop forever'))
    await nameIt('Save', 'Solar')
    expect(screen.queryByRole('dialog', { name: 'Save tune' })).not.toBeInTheDocument()
    expect(status()).toBe('Saved')
    expect(options()).toEqual(['Blues (12 bars)', 'Rhythm Changes (32 bars)', 'Solar (1 bar)'])

    const { engine } = await reload()
    expect(tune()).toHaveValue('blues-f')
    await userEvent.selectOptions(tune(), screen.getByRole('option', { name: 'Solar (1 bar)' }))
    expect(status()).toBe('Saved')
    expect(screen.getByLabelText('Loop forever')).toBeChecked()
    await userEvent.click(button('Play'))
    expect(engine.play.mock.calls[0][0]).toMatchObject({
      key: 'F',
      loop: true,
      bars: [[{ symbol: 'G9', beats: 4 }]],
    })
  })

  it('loads the key, tempo and choruses, but leaves the mixer alone', async () => {
    const { engine } = await setup()
    await userEvent.selectOptions(screen.getByLabelText('Key'), 'D')
    await waitFor(() => expect(button('Save as')).toBeEnabled())
    fireEvent.change(screen.getByRole('slider', { name: 'Tempo' }), { target: { value: '200' } })
    fireEvent.change(screen.getByLabelText('Choruses'), { target: { value: '5' } })
    await nameIt('Save as', 'Fast blues') // a preset can be saved without editing it
    await userEvent.selectOptions(tune(), 'blues-f')
    fireEvent.change(screen.getByRole('slider', { name: 'Tempo' }), { target: { value: '90' } })
    fireEvent.change(screen.getByLabelText('Choruses'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Bass volume'), { target: { value: '33' } })
    await userEvent.selectOptions(tune(), screen.getByRole('option', { name: /Fast blues/ }))
    expect(screen.getByLabelText('Key')).toHaveValue('D')
    expect(screen.getByRole('slider', { name: 'Tempo' })).toHaveValue('200')
    expect(engine.setTempo).toHaveBeenLastCalledWith(200)
    expect(screen.getByLabelText('Choruses')).toHaveValue(5)
    expect(screen.getByLabelText('Bass volume')).toHaveValue('33')
    expect(localStorage.getItem('jazz-bassline-generator.tunes')).not.toContain('olume')
  })

  it('edits a saved tune and saves it again under the same name', async () => {
    const { reload } = await setup()
    await nameIt('Save as', 'Solar')
    await write('G7')
    expect(status()).toBe('Unsaved changes')
    await userEvent.click(button('Undo'))
    expect(status()).toBe('Saved') // back to what was saved
    await write('D7')
    await userEvent.click(button('Save'))
    expect(status()).toBe('Saved')
    expect(button('Save')).toHaveFocus()
    await reload()
    expect(options()).toHaveLength(3)
    await userEvent.selectOptions(tune(), screen.getByRole('option', { name: /Solar/ }))
    await userEvent.click(button('Edit chart'))
    expect(button('Bar 1, beat 1: D7')).toBeInTheDocument()
  })

  it('refuses an empty or taken name, and can be cancelled', async () => {
    await setup()
    await nameIt('Save as', 'Solar')
    await userEvent.click(button('Save as'))
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Solar copy')
    await userEvent.clear(screen.getByRole('textbox', { name: 'Name' }))
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription('Give the tune a name.')
    await userEvent.keyboard('solar{Enter}')
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription(/already have a tune/)
    await userEvent.click(button('Cancel'))
    expect(screen.queryByRole('dialog', { name: 'Save tune' })).not.toBeInTheDocument()
    expect(button('Save as')).toHaveFocus()
    expect(options()).toHaveLength(3)
  })

  it('renames a tune without saving its other changes', async () => {
    await setup()
    await nameIt('Save as', 'Solar')
    await write('G7')
    await nameIt('Rename', 'Lunar')
    expect(options()).toContain('Lunar (1 bar)')
    expect(options()).not.toContain('Solar (1 bar)')
    expect(status()).toBe('Unsaved changes')
    await userEvent.selectOptions(tune(), 'blues-f') // discards them
    await userEvent.selectOptions(tune(), screen.getByRole('option', { name: /Lunar/ }))
    await userEvent.click(button('Edit chart'))
    expect(button('Bar 1, beat 1: F7')).toBeInTheDocument()
  })

  it('deletes a tune after asking, and goes back to the first preset', async () => {
    await setup()
    await nameIt('Save as', 'Solar')
    confirm.mockReturnValueOnce(false)
    await userEvent.click(button('Delete tune'))
    expect(confirm).toHaveBeenLastCalledWith("Delete “Solar”? This can't be undone.")
    expect(options()).toHaveLength(3)
    await userEvent.click(button('Delete tune'))
    expect(options()).toEqual(['Blues (12 bars)', 'Rhythm Changes (32 bars)'])
    expect(tune()).toHaveValue('blues-f')
    expect(tune()).toHaveFocus()
  })

  it('asks before losing changes to the music, when choosing another tune or starting a new one', async () => {
    await setup()
    await write('G7')
    confirm.mockReturnValue(false)
    await userEvent.selectOptions(tune(), 'rhythm-bb')
    expect(confirm).toHaveBeenLastCalledWith('Discard your unsaved changes to “My Blues”?')
    expect(tune()).toHaveValue('custom')
    expect(button('Bar 1, beat 1: G7')).toBeInTheDocument() // still editing
    await userEvent.click(button('Done'))
    await userEvent.click(button('New tune'))
    expect(confirm).toHaveBeenCalledTimes(2)
    confirm.mockReturnValue(true)
    await userEvent.selectOptions(tune(), 'rhythm-bb')
    expect(tune()).toHaveValue('rhythm-bb')
    expect(options()).toHaveLength(2)
  })

  it('does not ask about a new tempo, or a tune with nothing to lose', async () => {
    await setup()
    await nameIt('Save as', 'Solar')
    fireEvent.change(screen.getByRole('slider', { name: 'Tempo' }), { target: { value: '90' } })
    expect(status()).toBe('Unsaved changes')
    await userEvent.selectOptions(tune(), 'blues-f')
    await userEvent.click(button('New tune'))
    await userEvent.selectOptions(tune(), 'blues-f')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('has the browser ask before the page closes with unsaved music', async () => {
    await setup()
    const leave = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(leave()).toBe(false)
    await write('G7')
    expect(leave()).toBe(true)
    await nameIt('Save', 'Solar')
    expect(leave()).toBe(false)
  })

  it('says when a tune cannot be saved, and keeps it open', async () => {
    await setup()
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await write('G7')
    await nameIt('Save', 'Solar')
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription(/storage is full/)
    full.mockRestore()
    await userEvent.keyboard('{Enter}')
    expect(status()).toBe('Saved')
  })

  it('shows tunes saved in another tab', async () => {
    const { reload } = await setup()
    await nameIt('Save as', 'Solar')
    const text = localStorage.getItem('jazz-bassline-generator.tunes')!
    localStorage.clear()
    await reload()
    expect(options()).toHaveLength(2)
    localStorage.setItem('jazz-bassline-generator.tunes', text)
    fireEvent(window, new StorageEvent('storage', { key: 'jazz-bassline-generator.tunes' }))
    expect(options()).toContain('Solar (1 bar)')
  })

  it('warns about saved tunes it cannot read', async () => {
    localStorage.setItem('jazz-bassline-generator.tunes', 'not json')
    await setup()
    expect(screen.getByRole('alert')).toHaveTextContent("Some of your saved tunes couldn't be read")
  })
})

describe('a sleeping API server', () => {
  const asleep = () => vi.mocked(api.fetchHealth).mockRejectedValue(new api.ApiError(503, 'asleep'))
  const wakeUp = () => vi.mocked(api.fetchHealth).mockResolvedValue(true)
  const serverStatus = () => screen.getByRole('status', { name: 'API server' })
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('says nothing when the server answers promptly', async () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    await advance(10_000)
    expect(serverStatus()).toBeEmptyDOMElement()
    expect(screen.getByLabelText('Tune').closest('[inert]')).toBeNull()
    expect(api.fetchHealth).not.toHaveBeenCalled()
  })

  it('covers the panel on page load, then loads the tunes and chart', async () => {
    asleep()
    vi.mocked(api.fetchPresets).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    await advance(20_000)
    expect(serverStatus()).toHaveTextContent(/Waking up the API server…\s*This can take about a minute\./)
    expect(screen.getByLabelText('Tune').closest('[inert]')).not.toBeNull()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    wakeUp()
    await advance(3000)
    expect(serverStatus()).toBeEmptyDOMElement()
    expect(screen.getByLabelText('Tune').closest('[inert]')).toBeNull()
    expect(screen.getByLabelText('Tune')).toHaveValue('blues-f')
    expect(api.fetchChart).toHaveBeenCalledWith('blues-f', 'F')
  })

  it('offers to try again when the server never answers', async () => {
    asleep()
    vi.mocked(api.fetchPresets).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    await advance(90_000)
    expect(serverStatus()).toHaveTextContent("The API server didn't respond.")
    wakeUp()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await advance(0)
    expect(serverStatus()).toBeEmptyDOMElement()
    expect(screen.getByLabelText('Tune')).toHaveValue('blues-f')
  })

  it('wakes the server for a new key', async () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    await advance(0)
    asleep()
    vi.mocked(api.fetchChart).mockRejectedValueOnce(new api.ApiError(503, 'asleep'))
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'D' } })
    await advance(5000)
    expect(serverStatus()).toHaveTextContent('Waking up')
    wakeUp()
    await advance(3000)
    expect(serverStatus()).toBeEmptyDOMElement()
    expect(api.fetchChart).toHaveBeenLastCalledWith('blues-f', 'D')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('plays by itself once the server wakes after Play, and returns focus', async () => {
    const engine = fakeEngine()
    const fetchLine = vi.fn().mockRejectedValueOnce(new api.ApiError(503, 'asleep')).mockResolvedValue('line')
    engine.play.mockImplementation(async (opts) => {
      await opts.sendFirst!(fetchLine)
      engine.playing = true
    })
    render(<App engine={engine as unknown as AudioEngine} />)
    await advance(0)
    asleep()
    const play = screen.getByRole('button', { name: 'Play' })
    act(() => play.focus())
    fireEvent.click(play)
    await advance(5000)
    expect(serverStatus()).toHaveTextContent('Waking up')
    act(() => play.blur()) // as browsers do to an inert or disabled control
    wakeUp()
    await advance(3000)
    expect(engine.play).toHaveBeenCalledTimes(1)
    expect(fetchLine).toHaveBeenCalledTimes(2)
    expect(serverStatus()).toBeEmptyDOMElement()
    expect(screen.getByRole('button', { name: 'Stop' })).toHaveFocus()
  })
})

describe('sound status', () => {
  it('shows loading, then the sampled instruments', async () => {
    let resolve!: (s: SoundStatus) => void
    const engine = fakeEngine(() => new Promise((r) => (resolve = r)))
    render(<App engine={engine as unknown as AudioEngine} />)
    expect(screen.getByRole('status', { name: 'Sounds' })).toHaveTextContent('Loading sounds…')
    resolve(SAMPLED)
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Sounds' })).toHaveTextContent('Sampled bass & drums'),
    )
    expect(engine.preload).toHaveBeenCalledTimes(1)
  })

  it('shows Ogg Vorbis and logs why when MP3 was decoded late', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const engine = fakeEngine(async () => ({
      ...SAMPLED,
      format: 'ogg',
      formatReason: 'this browser decodes MP3 25 ms late',
    }))
    render(<App engine={engine as unknown as AudioEngine} />)
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Sounds' })).toHaveTextContent('Sampled bass & drums (Ogg Vorbis)'),
    )
    expect(info).toHaveBeenCalledWith('Using Ogg Vorbis samples: this browser decodes MP3 25 ms late')
    info.mockRestore()
  })

  it('names the instrument that fell back to the synth', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const engine = fakeEngine(async () => ({ ...SAMPLED, drums: 'synth', errors: ['Drum samples: 404'] }))
    render(<App engine={engine as unknown as AudioEngine} />)
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Sounds' })).toHaveTextContent(
        "Couldn't load drum samples — using synth drums",
      ),
    )
    expect(screen.getByRole('status', { name: 'Sounds' })).toHaveClass('fallback')
    expect(warn).toHaveBeenCalledWith('Drum samples: 404')
    warn.mockRestore()
  })

  it('keeps Play in "Loading…" until the sounds are ready', async () => {
    let resolve!: (s: SoundStatus) => void
    const engine = fakeEngine(() => new Promise((r) => (resolve = r)))
    render(<App engine={engine as unknown as AudioEngine} />)
    await waitFor(() => expect(api.fetchPresets).toHaveBeenCalled())
    const play = await screen.findByRole('button', { name: 'Loading…' })
    expect(play).toBeDisabled()
    resolve(SAMPLED)
    expect(await screen.findByRole('button', { name: 'Play' })).toBeEnabled()
  })

  it('logs an unexpected error while loading sounds', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const engine = fakeEngine(async () => {
      throw new Error('no audio')
    })
    render(<App engine={engine as unknown as AudioEngine} />)
    await waitFor(() => expect(error).toHaveBeenCalledWith('Loading sounds failed:', new Error('no audio')))
    expect(screen.getByRole('status', { name: 'Sounds' })).toHaveTextContent('Loading sounds…')
    error.mockRestore()
  })
})
