import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import * as api from './api'
import type { AudioEngine, PlayOptions, SoundStatus } from './audio/engine'

vi.mock('tone', () => import('./test/toneMock'))
vi.mock('./api', async (orig) => ({
  ...(await orig<typeof import('./api')>()),
  fetchPresets: vi.fn(),
  fetchChart: vi.fn(),
}))
const slashEl = document.createElementNS('http://www.w3.org/2000/svg', 'g')
slashEl.scrollIntoView = () => {}
vi.mock('./notation/renderChart', () => ({
  renderChart: vi.fn(() => ({ beats: new Map([['2:1', slashEl]]), height: 100 })),
  slashKey: (bar: number, beat: number) => `${bar}:${beat}`,
}))

const presets = [
  { id: 'blues-f', name: 'Blues', default_key: 'F', bars_count: 12 },
  { id: 'rhythm-bb', name: 'Rhythm Changes', default_key: 'Bb', bars_count: 32 },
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
  vi.mocked(api.fetchPresets).mockResolvedValue(presets)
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
    expect(await screen.findByRole('alert')).toHaveTextContent(/backend running/)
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
