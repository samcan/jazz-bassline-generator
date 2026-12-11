import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import * as api from './api'
import type { AudioEngine, SoundStatus } from './audio/engine'

vi.mock('tone', () => import('./test/toneMock'))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), fetchPresets: vi.fn() }))

const presets = [
  { id: 'blues-f', name: 'Jazz Blues', default_key: 'F', bars_count: 12 },
  { id: 'rhythm-bb', name: 'Rhythm Changes', default_key: 'Bb', bars_count: 32 },
]

const SAMPLED: SoundStatus = { bass: 'samples', drums: 'samples', format: 'mp3', errors: [] }

function fakeEngine(preload: () => Promise<SoundStatus> = async () => SAMPLED) {
  const engine = {
    playing: false,
    preload: vi.fn(preload),
    play: vi.fn(async () => {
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

beforeEach(() => {
  vi.mocked(api.fetchPresets).mockResolvedValue(presets)
})

describe('App', () => {
  it('renders the title', () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    expect(screen.getByRole('heading', { name: /jazz bassline generator/i })).toBeInTheDocument()
  })

  it('switches the title font with the header font switcher', async () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    const title = screen.getByRole('heading', { name: /jazz bassline generator/i })
    expect(title.style.fontFamily).toBe('')
    await userEvent.selectOptions(screen.getByLabelText('Header font'), 'Limelight')
    expect(title.style.fontFamily).toContain('Limelight')
    await userEvent.selectOptions(screen.getByLabelText('Header font'), 'Original')
    expect(title.style.fontFamily).toBe('')
  })

  it('has a third-party notices link in the footer', () => {
    render(<App engine={fakeEngine() as unknown as AudioEngine} />)
    const footer = screen.getByRole('contentinfo')
    expect(within(footer).getByRole('button', { name: 'Third-party notices' })).toBeInTheDocument()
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
