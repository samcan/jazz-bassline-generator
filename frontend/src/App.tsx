import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import './App.css'
import { fetchChart, fetchChordTypes, fetchPresets, type Chart, type ChordType, type Preset } from './api'
import { AudioEngine, type Position, type SoundStatus } from './audio/engine'
import BarTools from './components/BarTools'
import ChartToolbar from './components/ChartToolbar'
import ChordChart from './components/ChordChart'
import Controls, { type ControlsState } from './components/Controls'
import ThirdPartyNotices from './components/ThirdPartyNotices'
import WakeGate from './components/WakeGate'
import { ServerWake } from './serverWake'
import { soundStatusText } from './soundStatus'
import {
  CUSTOM_ID,
  START,
  blankForm,
  change,
  formOf,
  isPlayable,
  startHistory,
  undo,
  type Form,
  type History,
  type Spot,
} from './tune/edit'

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

/** The tune being edited: a copy of a preset, with its own chords. */
interface CustomTune {
  key: string
  history: History
}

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
  const [presetChart, setPresetChart] = useState<Chart | null>(null)
  const [chordTypes, setChordTypes] = useState<ChordType[] | null>(null)
  const [custom, setCustom] = useState<CustomTune | null>(null)
  const [editing, setEditing] = useState(false)
  const [selected, setSelected] = useState<Spot>(START)
  const [focusChart, setFocusChart] = useState(false)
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

  useEffect(() => {
    wake
      .run(fetchChordTypes)
      .then(setChordTypes)
      .catch((e) =>
        setError((shown) => shown ?? `The chart can't be edited, because the chords didn't load (${e.message})`),
      )
  }, [wake])

  useEffect(() => () => engine.stop(), [engine])

  // Load the chord chart whenever the tune or key changes.
  useEffect(() => {
    if (!state.presetId || state.presetId === CUSTOM_ID) return
    let cancelled = false
    wake
      .run(() => fetchChart(state.presetId, state.keyName))
      .then((c) => {
        if (!cancelled) setPresetChart(c)
      })
      .catch((e) => {
        if (!cancelled) setError(`Couldn't load the chord chart (${e.message})`)
      })
    return () => {
      cancelled = true
    }
  }, [wake, state.presetId, state.keyName])

  const isCustom = state.presetId === CUSTOM_ID && custom !== null
  const customForm = isCustom ? custom.history.form : null
  const customChart = useMemo<Chart | null>(
    () => customForm && { preset_id: CUSTOM_ID, key: state.keyName, ...customForm },
    [customForm, state.keyName],
  )
  const chart = customChart ?? presetChart
  // Until a new preset or key has loaded, the chart is still the old one.
  const chartReady = chart?.preset_id === state.presetId && chart.key === state.keyName
  // Undo can take away the selected bar.
  const spot = chart && selected.bar >= chart.bars.length ? { ...selected, bar: chart.bars.length - 1 } : selected
  const tunes = custom
    ? [
        ...presets,
        { id: CUSTOM_ID, name: 'Custom', default_key: custom.key, bars_count: custom.history.form.bars.length },
      ]
    : presets

  const startEditing = (focus: boolean) => {
    if (playing) onStop()
    setSelected(START)
    setFocusChart(focus)
    setEditing(true)
  }

  const onEdit = () => {
    if (!isCustom && custom && !window.confirm('Editing this tune replaces your custom tune. Carry on?')) return
    startEditing(false)
  }

  const onNew = () => {
    if (custom && !window.confirm('Starting a new tune replaces your custom tune. Carry on?')) return
    setCustom({ key: state.keyName, history: startHistory(blankForm()) })
    setState((s) => ({ ...s, presetId: CUSTOM_ID }))
    startEditing(true) // the New button goes away, so move the focus to the chart
  }

  const onEditForm = (form: Form) => {
    if (isCustom) {
      setCustom({ ...custom, history: change(custom.history, form) })
    } else if (chart) {
      // The first edit of a preset makes a copy, in the key it's shown in.
      setCustom({ key: state.keyName, history: change(startHistory(formOf(chart)), form) })
      setState((s) => ({ ...s, presetId: CUSTOM_ID }))
    }
  }

  const onChange = (patch: Partial<ControlsState>) => {
    if (patch.presetId !== undefined) setEditing(false)
    else if (patch.keyName !== undefined && isCustom) setCustom({ ...custom, key: patch.keyName })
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
    setEditing(false)
    try {
      await engine.play({
        presetId: state.presetId,
        bars: customForm?.bars,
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
            presets={tunes}
            state={state}
            playing={playing}
            loading={loading || !sounds}
            blocked={
              customForm && !isPlayable(customForm) ? 'Bar 1 needs a chord on beat 1 before this can play.' : null
            }
            onChange={onChange}
            onPlay={() => void onPlay()}
            onStop={onStop}
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <ChordChart
            chart={chart}
            position={position}
            editing={
              editing && chartReady && chordTypes
                ? {
                    types: chordTypes,
                    selected: spot,
                    onSelect: setSelected,
                    autoFocus: focusChart,
                    onChange: onEditForm,
                  }
                : null
            }
            toolbar={
              <ChartToolbar
                editing={editing}
                canEdit={editing || (chartReady && chordTypes !== null && !loading)}
                canCreate={chordTypes !== null && !loading}
                canUndo={isCustom && custom.history.past.length > 0}
                onNew={onNew}
                onEdit={onEdit}
                onDone={() => setEditing(false)}
                onUndo={() => isCustom && setCustom({ ...custom, history: undo(custom.history) })}
              >
                {chart && chartReady && (
                  <BarTools
                    form={chart}
                    bar={spot.bar}
                    onChange={(form, bar) => {
                      onEditForm({ bars: form.bars, sections: form.sections })
                      setSelected({ bar, beat: 0 })
                    }}
                  />
                )}
              </ChartToolbar>
            }
          />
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
