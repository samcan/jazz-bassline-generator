import { NOTICES_FILE, type NoticesFile } from './thirdPartyNotices'

export interface Preset {
  id: string
  name: string
  default_key: string
  bars_count: number
}

export interface NoteEvent {
  chorus: number
  bar: number
  beat: number
  midi: number
  duration_beats: number
}

/** A type of chord the API knows, such as m7. */
export interface ChordType {
  quality: string
  /** What can follow the root in a chord symbol; "" for a plain major triad. */
  suffixes: string[]
  /** Semitones above the root, 0-11. */
  notes: number[]
}

export interface Bassline {
  preset_id: string
  key: string
  seed: number
  beats_per_bar: number
  form_bars: number
  choruses: number
  notes: NoteEvent[]
}

export interface ChartChord {
  /** null for a blank: the chord before it carries on. */
  symbol: string | null
  beats: number
}

export interface ChartSection {
  label: string
  start_bar: number
}

export interface Chart {
  preset_id: string
  key: string
  sections: ChartSection[]
  bars: ChartChord[][]
}

export interface BasslineRequest {
  presetId: string
  /** The chords of a custom tune, played instead of a preset. */
  bars?: ChartChord[][]
  key: string
  choruses: number
  seed?: number
  /** End on the root of the last chord, instead of leading back to the top. */
  ending?: boolean
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch {
      // body wasn't JSON; keep statusText
    }
    throw new ApiError(res.status, `API error ${res.status}: ${detail}`)
  }
  return (await res.json()) as T
}

/**
 * Whether the API server is awake. Only the API's own reply counts: while the
 * server wakes up, the host may answer with an error or a page of its own.
 */
export async function fetchHealth(signal?: AbortSignal): Promise<boolean> {
  const body = await handle<{ status?: unknown } | null>(await fetch('/api/health', { cache: 'no-store', signal }))
  return body?.status === 'ok'
}

export async function fetchPresets(): Promise<Preset[]> {
  return handle<Preset[]>(await fetch('/api/presets'))
}

export async function fetchChordTypes(): Promise<ChordType[]> {
  return handle<ChordType[]>(await fetch('/api/chord-types'))
}

export async function fetchBassline(req: BasslineRequest): Promise<Bassline> {
  const body: Record<string, unknown> = {
    ...(req.bars ? { bars: req.bars } : { preset_id: req.presetId }),
    key: req.key,
    choruses: req.choruses,
  }
  if (req.seed !== undefined) body.seed = req.seed
  if (req.ending) body.ending = true
  const res = await fetch('/api/bassline', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return handle<Bassline>(res)
}

/** The third-party license notices, a static file served with the app. */
export async function fetchThirdPartyNotices(): Promise<NoticesFile> {
  return handle<NoticesFile>(await fetch(`${import.meta.env.BASE_URL}${NOTICES_FILE}`))
}

export async function fetchChart(presetId: string, key: string): Promise<Chart> {
  const params = new URLSearchParams({ preset_id: presetId, key })
  return handle<Chart>(await fetch(`/api/chart?${params}`))
}
