import { useEffect, useState, useSyncExternalStore } from 'react'
import './App.css'
import { fetchChart, fetchPresets, type Chart, type Preset } from './api'
import { AudioEngine, type Position, type SoundStatus } from './audio/engine'
import ChordChart from './components/ChordChart'
import Controls, { type ControlsState } from './components/Controls'
import ThirdPartyNotices from './components/ThirdPartyNotices'
import WakeGate from './components/WakeGate'
import { ServerWake } from './serverWake'
import { soundStatusText } from './soundStatus'

const INITIAL: ControlsState = {
  presetId: '',
  keyName: 'F',
  tempo: 120,
  choruses: 3,
  loop: false,
  bassVolume: 80,
  drumVolume: 60,
  bassMuted: false,
  drumsMuted: false,
}

const SOURCE_URL = 'https://github.com/samcan/jazz-bassline-generator'

export interface AppProps {
  engine?: AudioEngine
  wake?: ServerWake
}

export default function App({ engine: injected, wake: injectedWake }: AppProps) {
  const [engine] = useState<AudioEngine>(() => injected ?? new AudioEngine())
  const [wake] = useState<ServerWake>(() => injectedWake ?? new ServerWake())
  const wakeStatus = useSyncExternalStore(wake.subscribe, wake.getStatus)
  const [presets, setPresets] = useState<Preset[]>([])
  const [state, setState] = useState<ControlsState>(INITIAL)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [chart, setChart] = useState<Chart | null>(null)
  const [sounds, setSounds] = useState<SoundStatus | null>(null)
  const [position, setPosition] = useState<Position | null>(null)

  useEffect(() => {
    let active = true
    engine
      .preload()
      .then((status) => {
        if (!active) return
        setSounds(status)
        // Details for debugging; the status line names the instrument.
        for (const err of status.errors) console.warn(err)
        if (status.formatReason) console.info(`Using Ogg Vorbis samples: ${status.formatReason}`)
      })
      // preload() reports sample failures in its result; this is only for
      // unexpected errors, such as Tone.js failing to create a node.
      .catch((err: unknown) => console.error('Loading sounds failed:', err))
    return () => {
      active = false
    }
  }, [engine])

  useEffect(() => {
    wake
      .run(fetchPresets)
      .then((list) => {
        setPresets(list)
        if (list.length) {
          setState((s) => (s.presetId ? s : { ...s, presetId: list[0].id, keyName: list[0].default_key }))
        }
      })
      .catch((e) => setError(`Couldn't load the tunes. Reload the page to try again. (${e.message})`))
  }, [wake])

  useEffect(() => () => engine.stop(), [engine])

  // Load the chord chart whenever the tune or key changes.
  useEffect(() => {
    if (!state.presetId) return
    let cancelled = false
    wake
      .run(() => fetchChart(state.presetId, state.keyName))
      .then((c) => {
        if (!cancelled) setChart(c)
      })
      .catch((e) => {
        if (!cancelled) setError(`Couldn't load the chord chart (${e.message})`)
      })
    return () => {
      cancelled = true
    }
  }, [wake, state.presetId, state.keyName])

  const onChange = (patch: Partial<ControlsState>) => {
    if (patch.tempo !== undefined) engine.setTempo(patch.tempo)
    if (patch.bassVolume !== undefined) engine.setVolume('bass', patch.bassVolume / 100)
    if (patch.drumVolume !== undefined) engine.setVolume('drums', patch.drumVolume / 100)
    if (patch.bassMuted !== undefined) engine.setMute('bass', patch.bassMuted)
    if (patch.drumsMuted !== undefined) engine.setMute('drums', patch.drumsMuted)
    if (playing && (patch.presetId !== undefined || patch.keyName !== undefined)) {
      engine.stop()
      setPlaying(false)
      setPosition(null)
    }
    setState((s) => ({ ...s, ...patch }))
  }

  const onPlay = async () => {
    setError(null)
    setLoading(true)
    try {
      await engine.play({
        presetId: state.presetId,
        key: state.keyName,
        tempo: state.tempo,
        choruses: state.choruses,
        loop: state.loop,
        sendFirst: wake.run,
        onEnd: () => setPlaying(false),
        onPosition: setPosition,
        onError: (e) => {
          engine.stop()
          setPlaying(false)
          setError(`Playback stopped: ${e instanceof Error ? e.message : String(e)}`)
        },
      })
      setPlaying(engine.playing)
    } catch (e) {
      engine.stop()
      setPlaying(false)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  const onStop = () => {
    engine.stop()
    setPlaying(false)
    setPosition(null)
  }

  return (
    <>
      <main className="app">
        <header>
          <h1>Jazz Bassline Generator</h1>
          <p className="tagline">Walking bass &amp; swing drums to solo over</p>
        </header>
        <WakeGate status={wakeStatus} onRetry={wake.retry}>
          <Controls
            presets={presets}
            state={state}
            playing={playing}
            loading={loading || !sounds}
            onChange={onChange}
            onPlay={() => void onPlay()}
            onStop={onStop}
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <ChordChart chart={chart} position={position} />
        </WakeGate>
        <p className={`sound-status${sounds?.errors.length ? ' fallback' : ''}`} role="status" aria-label="Sounds">
          {soundStatusText(sounds)}
        </p>
      </main>
      <footer className="site-footer">
        <ThirdPartyNotices />
        <span className="footer-separator" aria-hidden="true">
          ♪
        </span>
        <a
          className="source-link"
          href={SOURCE_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Source (opens in a new tab)"
        >
          Source
        </a>
      </footer>
    </>
  )
}
