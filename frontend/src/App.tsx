import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import './App.css'
import { fetchChart, fetchChordTypes, fetchPresets, type Chart, type ChordType, type Preset } from './api'
import { AudioEngine, type Position, type SoundStatus } from './audio/engine'
import BarTools from './components/BarTools'
import ChartToolbar from './components/ChartToolbar'
import ChordChart from './components/ChordChart'
import Controls, { type ControlsState } from './components/Controls'
import NameDialog from './components/NameDialog'
import ThirdPartyNotices from './components/ThirdPartyNotices'
import TuneTools, { type TuneStatus } from './components/TuneTools'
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
import {
  MAX_NAME_LENGTH,
  STORAGE_KEY,
  nameProblem,
  newTuneId,
  putTune,
  readTunes,
  removeTune,
  sameMusic,
  sameSettings,
  type SavedTune,
  type TuneSettings,
} from './tune/storage'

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

/** The user's own tune that is open: a saved one, or a new one or copy of a preset that isn't saved yet. */
interface OwnTune {
  id: string | null
  name: string
  history: History
  /** As it was last saved. */
  saved: TuneSettings | null
}

/** A saved tune's id in the Tune menu. */
const menuId = (id: string | null) => (id === null ? CUSTOM_ID : `tune:${id}`)
const isOwnId = (id: string) => id === CUSTOM_ID || id.startsWith('tune:')
const barCount = (form: Form) => `${form.bars.length} ${form.bars.length === 1 ? 'bar' : 'bars'}`
const DAMAGED = "Some of your saved tunes couldn't be read. The app will keep a copy of the damaged data."

type Naming = 'save' | 'rename'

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
  const [stored] = useState(() => readTunes())
  const [saved, setSaved] = useState<SavedTune[]>(stored.tunes)
  const [error, setError] = useState<string | null>(stored.damaged ? DAMAGED : null)
  const [presetChart, setPresetChart] = useState<Chart | null>(null)
  const [chordTypes, setChordTypes] = useState<ChordType[] | null>(null)
  const [own, setOwn] = useState<OwnTune | null>(null)
  const [naming, setNaming] = useState<Naming | null>(null)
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
    if (!state.presetId || isOwnId(state.presetId)) return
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

  // Tunes saved or deleted in another tab.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === null) setSaved(readTunes().tunes)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const ownForm = own?.history.form ?? null
  const ownChart = useMemo<Chart | null>(
    () => ownForm && { preset_id: state.presetId, key: state.keyName, ...ownForm },
    [ownForm, state.presetId, state.keyName],
  )
  const chart = ownChart ?? presetChart
  // Until a new preset or key has loaded, the chart is still the old one.
  const chartReady = chart?.preset_id === state.presetId && chart.key === state.keyName
  // Undo can take away the selected bar.
  const spot = chart && selected.bar >= chart.bars.length ? { ...selected, bar: chart.bars.length - 1 } : selected

  const settingsOf = (form: Form): TuneSettings => ({
    form,
    key: state.keyName,
    tempo: state.tempo,
    choruses: state.choruses,
    loop: state.loop,
  })
  let tuneStatus: TuneStatus = 'preset'
  if (own) {
    const listed = own.saved !== null && saved.some((t) => t.id === own.id)
    if (!listed) tuneStatus = 'new'
    else tuneStatus = sameSettings(own.saved!, settingsOf(own.history.form)) ? 'saved' : 'edited'
  }
  // Worth asking about before it's lost. A new tempo alone isn't: that changes all the time while practicing.
  const unsavedMusic =
    own !== null && (own.saved ? !sameMusic(own.saved, settingsOf(own.history.form)) : own.history.past.length > 0)

  // Ask before closing or reloading the page, in the browser's own words.
  useEffect(() => {
    if (!unsavedMusic) return
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [unsavedMusic])

  const myTunes = saved.map((t) => ({
    id: menuId(t.id),
    name: t.name,
    detail: barCount(own?.id === t.id ? own.history.form : t.form),
  }))
  // The open tune may not be in the list: never saved, or deleted in another tab.
  if (own && !saved.some((t) => t.id === own.id))
    myTunes.push({ id: menuId(own.id), name: own.name, detail: `${barCount(own.history.form)}, not saved` })

  /** Whether the open tune can be closed: it's saved, or the user agrees to lose the changes. */
  const canLeave = () => !unsavedMusic || window.confirm(`Discard your unsaved changes to “${own!.name}”?`)

  const startEditing = (focus: boolean) => {
    if (playing) onStop()
    setSelected(START)
    setFocusChart(focus)
    setEditing(true)
  }

  const onNew = () => {
    if (!canLeave()) return
    setOwn({ id: null, name: 'New tune', history: startHistory(blankForm()), saved: null })
    setState((s) => ({ ...s, presetId: CUSTOM_ID }))
    startEditing(true) // the New button goes away, so move the focus to the chart
  }

  const onEditForm = (form: Form) => {
    if (own) {
      setOwn({ ...own, history: change(own.history, form) })
    } else if (chart) {
      // The first edit of a preset makes a copy, in the key it's shown in.
      setOwn({ id: null, name: presetName(), history: change(startHistory(formOf(chart)), form), saved: null })
      setState((s) => ({ ...s, presetId: CUSTOM_ID }))
    }
  }

  const presetName = () => `My ${presets.find((p) => p.id === state.presetId)?.name ?? 'tune'}`

  const suggestedName = () => {
    if (!own) return presetName()
    // Saving a saved tune under another name makes a copy.
    return own.saved && naming === 'save' ? `${own.name} copy`.slice(0, MAX_NAME_LENGTH) : own.name
  }

  /** Save the open tune as it is now, or a copy of a preset. Returns what went wrong, or null. */
  const store = (id: string, name: string): string | null => {
    if (!chart || !chartReady) return 'The chart is still loading.'
    const settings = settingsOf(formOf(chart))
    try {
      setSaved(putTune({ id, name, ...settings }))
    } catch (e) {
      return e instanceof Error ? e.message : String(e)
    }
    setOwn({ id, name, history: own?.history ?? startHistory(settings.form), saved: settings })
    setState((s) => ({ ...s, presetId: menuId(id) }))
    return null
  }

  const onSave = () => {
    if (own?.id) setError(store(own.id, own.name))
    else setNaming('save')
  }

  const onName = (name: string): string | null => {
    const renamed = naming === 'rename' && own?.id ? own : null
    const problem = nameProblem(name, saved, renamed?.id ?? null)
    if (problem) return problem
    if (!renamed) return store(newTuneId(), name)
    try {
      // Only the name changes: edits that aren't saved yet stay that way.
      setSaved(putTune({ id: renamed.id!, name, ...renamed.saved! }))
    } catch (e) {
      return e instanceof Error ? e.message : String(e)
    }
    setOwn({ ...renamed, name })
    return null
  }

  const onDelete = () => {
    if (!own?.id || !window.confirm(`Delete “${own.name}”? This can't be undone.`)) return
    try {
      setSaved(removeTune(own.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return
    }
    if (playing) onStop()
    setOwn(null)
    setEditing(false)
    if (presets.length) setState((s) => ({ ...s, presetId: presets[0].id, keyName: presets[0].default_key }))
    document.getElementById('tune')?.focus() // the Delete button goes away
  }

  const onChange = (change: Partial<ControlsState>) => {
    let patch = change
    if (patch.presetId !== undefined) {
      if (!canLeave()) return
      const tune = saved.find((t) => menuId(t.id) === patch.presetId)
      if (tune) {
        const { id, name, form, key, tempo, choruses, loop } = tune
        setOwn({ id, name, history: startHistory(form), saved: { form, key, tempo, choruses, loop } })
        patch = { ...patch, keyName: key, tempo, choruses, loop }
      } else {
        setOwn(null)
      }
      setEditing(false)
    }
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
        bars: ownForm?.bars,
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
            myTunes={myTunes}
            state={state}
            playing={playing}
            loading={loading || !sounds}
            blocked={ownForm && !isPlayable(ownForm) ? 'Bar 1 needs a chord on beat 1 before this can play.' : null}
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
                canUndo={own !== null && own.history.past.length > 0}
                onNew={onNew}
                onEdit={() => startEditing(false)}
                onDone={() => setEditing(false)}
                onUndo={() => own && setOwn({ ...own, history: undo(own.history) })}
                tuneTools={
                  <TuneTools
                    status={tuneStatus}
                    canSave={chartReady}
                    onSave={onSave}
                    onSaveAs={() => setNaming('save')}
                    onRename={() => setNaming('rename')}
                    onDelete={onDelete}
                  />
                }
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
        {naming && (
          <NameDialog
            title={naming === 'rename' ? 'Rename tune' : 'Save tune'}
            initial={suggestedName()}
            onSubmit={onName}
            onClose={() => setNaming(null)}
          />
        )}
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
