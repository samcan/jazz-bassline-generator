import type { Preset } from '../api'
import { KEYS } from '../audio/schedule'
import IconButton from './IconButton'

export interface ControlsState {
  presetId: string
  keyName: string
  tempo: number
  choruses: number
  loop: boolean
  bassVolume: number // 0-100
  drumVolume: number // 0-100
  bassMuted: boolean
  drumsMuted: boolean
}

/** One of the user's own tunes, in the Tune menu. */
export interface MyTune {
  id: string
  name: string
  /** e.g. "12 bars" */
  detail: string
}

export interface ControlsProps {
  presets: Preset[]
  myTunes?: MyTune[]
  state: ControlsState
  playing: boolean
  loading: boolean
  /** Why the tune can't play yet, if it can't. */
  blocked?: string | null
  onChange: (patch: Partial<ControlsState>) => void
  onPlay: () => void
  onStop: () => void
}

export const MIN_TEMPO = 60
export const MAX_TEMPO = 300
export const MAX_CHORUSES = 16

export default function Controls({
  presets,
  myTunes = [],
  state,
  playing,
  loading,
  blocked,
  onChange,
  onPlay,
  onStop,
}: ControlsProps) {
  return (
    <form className="controls" onSubmit={(e) => e.preventDefault()}>
      <div className="row">
        <label className="field tune-field">
          <span>Tune</span>
          <select
            id="tune"
            aria-label="Tune"
            value={state.presetId}
            onChange={(e) => {
              const preset = presets.find((p) => p.id === e.target.value)
              onChange({ presetId: e.target.value, ...(preset ? { keyName: preset.default_key } : {}) })
            }}
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.bars_count} bars)
              </option>
            ))}
            {myTunes.length > 0 && (
              <optgroup label="My tunes">
                {myTunes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.detail})
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>

        <label className="field">
          <span>Key</span>
          <select aria-label="Key" value={state.keyName} onChange={(e) => onChange({ keyName: e.target.value })}>
            {KEYS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="field">
        <span>
          Tempo <output className="value">{state.tempo} BPM</output>
        </span>
        <input
          aria-label="Tempo"
          type="range"
          min={MIN_TEMPO}
          max={MAX_TEMPO}
          step={1}
          value={state.tempo}
          onChange={(e) => onChange({ tempo: Number(e.target.value) })}
        />
      </label>

      <div className="row">
        <label className="field">
          <span>Choruses</span>
          <input
            aria-label="Choruses"
            type="number"
            min={1}
            max={MAX_CHORUSES}
            value={state.choruses}
            disabled={state.loop || playing}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value))
              if (Number.isFinite(n)) onChange({ choruses: Math.min(MAX_CHORUSES, Math.max(1, n)) })
            }}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={state.loop}
            disabled={playing}
            onChange={(e) => onChange({ loop: e.target.checked })}
          />
          Loop forever
        </label>
      </div>

      <fieldset className="mixer">
        <legend>Mixer</legend>
        <div className="channel">
          <label className="field">
            <span>Bass</span>
            <input
              aria-label="Bass volume"
              type="range"
              min={0}
              max={100}
              value={state.bassVolume}
              onChange={(e) => onChange({ bassVolume: Number(e.target.value) })}
            />
          </label>
          <IconButton
            icon={state.bassMuted ? 'muted' : 'unmuted'}
            label="Mute bass"
            className={state.bassMuted ? 'mute on' : 'mute'}
            aria-pressed={state.bassMuted}
            onClick={() => onChange({ bassMuted: !state.bassMuted })}
          />
        </div>
        <div className="channel">
          <label className="field">
            <span>Drums</span>
            <input
              aria-label="Drums volume"
              type="range"
              min={0}
              max={100}
              value={state.drumVolume}
              onChange={(e) => onChange({ drumVolume: Number(e.target.value) })}
            />
          </label>
          <IconButton
            icon={state.drumsMuted ? 'muted' : 'unmuted'}
            label="Mute drums"
            className={state.drumsMuted ? 'mute on' : 'mute'}
            aria-pressed={state.drumsMuted}
            onClick={() => onChange({ drumsMuted: !state.drumsMuted })}
          />
        </div>
      </fieldset>

      {playing ? (
        <IconButton icon="stop" label="Stop" className="transport stop" onClick={onStop} />
      ) : (
        <IconButton
          icon={loading ? 'loading' : 'play'}
          label={loading ? 'Loading…' : 'Play'}
          className="transport play"
          onClick={onPlay}
          disabled={loading || !state.presetId || Boolean(blocked)}
          aria-describedby={blocked ? 'play-blocked' : undefined}
        />
      )}
      {blocked && (
        <p id="play-blocked" className="play-blocked">
          {blocked}
        </p>
      )}
    </form>
  )
}
