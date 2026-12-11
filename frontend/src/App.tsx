import { useEffect, useState } from 'react'
import './App.css'
import { fetchPresets, type Preset } from './api'
import { AudioEngine } from './audio/engine'
import Controls, { type ControlsState } from './components/Controls'
import ThirdPartyNotices from './components/ThirdPartyNotices'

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

export interface AppProps {
  engine?: AudioEngine
}

export default function App({ engine: injected }: AppProps) {
  const [engine] = useState<AudioEngine>(() => injected ?? new AudioEngine())
  const [presets, setPresets] = useState<Preset[]>([])
  const [state, setState] = useState<ControlsState>(INITIAL)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchPresets()
      .then((list) => {
        setPresets(list)
        if (list.length) {
          setState((s) => (s.presetId ? s : { ...s, presetId: list[0].id, keyName: list[0].default_key }))
        }
      })
      .catch((e) => setError(`Couldn't load tunes. Is the backend running? (${e.message})`))
  }, [])

  useEffect(() => () => engine.stop(), [engine])

  const onChange = (patch: Partial<ControlsState>) => {
    if (patch.tempo !== undefined) engine.setTempo(patch.tempo)
    if (patch.bassVolume !== undefined) engine.setVolume('bass', patch.bassVolume / 100)
    if (patch.drumVolume !== undefined) engine.setVolume('drums', patch.drumVolume / 100)
    if (patch.bassMuted !== undefined) engine.setMute('bass', patch.bassMuted)
    if (patch.drumsMuted !== undefined) engine.setMute('drums', patch.drumsMuted)
    if (playing && (patch.presetId !== undefined || patch.keyName !== undefined)) {
      engine.stop()
      setPlaying(false)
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
        onEnd: () => setPlaying(false),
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
  }

  return (
    <>
      <main className="app">
        <header>
          <h1>Jazz Bassline Generator</h1>
          <p className="tagline">Walking bass &amp; swing drums to solo over</p>
        </header>
        <Controls
          presets={presets}
          state={state}
          playing={playing}
          loading={loading}
          onChange={onChange}
          onPlay={() => void onPlay()}
          onStop={onStop}
        />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </main>
      <footer className="site-footer">
        <ThirdPartyNotices />
      </footer>
    </>
  )
}
