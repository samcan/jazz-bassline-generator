// Saving tunes in the browser's storage.
import type { ChartChord, ChartSection } from '../api'
import { KEYS } from '../audio/schedule'
import { MAX_CHORUSES, MAX_TEMPO, MIN_TEMPO } from '../components/Controls'
import { MAX_BARS, type Form } from './edit'

export const STORAGE_KEY = 'jazz-bassline-generator.tunes'
/** Where the stored text is kept if some of it can't be read, so that saving doesn't destroy it. */
export const DAMAGED_KEY = `${STORAGE_KEY}.damaged`
export const MAX_NAME_LENGTH = 40

/** What a tune is saved with: everything but the mixer. */
export interface TuneSettings {
  form: Form
  key: string
  tempo: number
  choruses: number
  loop: boolean
}

export interface SavedTune extends TuneSettings {
  id: string
  name: string
}

/** Why a tune couldn't be saved or deleted, in words for the user. */
export class StorageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'StorageError'
  }
}

/** Gets the storage. Just reading `window.localStorage` can fail, when the browser blocks it. */
export type GetStorage = () => Storage
export const browserStorage: GetStorage = () => window.localStorage

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function isBar(v: unknown): v is ChartChord[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > 2) return false
  const beats = 4 / v.length
  return v.every(
    (c) =>
      isObject(c) &&
      c.beats === beats &&
      (c.symbol === null || (typeof c.symbol === 'string' && /^[A-G][b#]?\S{0,18}$/.test(c.symbol))),
  )
}

const isSection = (v: unknown, bars: number): v is ChartSection =>
  isObject(v) &&
  typeof v.label === 'string' &&
  Number.isInteger(v.start_bar) &&
  Number(v.start_bar) >= 0 &&
  Number(v.start_bar) < bars

const isBetween = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && Number(v) >= min && Number(v) <= max

function isTune(v: unknown): v is SavedTune {
  if (!isObject(v) || !isObject(v.form)) return false
  const { bars, sections } = v.form
  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    v.name.trim() !== '' &&
    KEYS.some((k) => k === v.key) &&
    isBetween(v.tempo, MIN_TEMPO, MAX_TEMPO) &&
    isBetween(v.choruses, 1, MAX_CHORUSES) &&
    typeof v.loop === 'boolean' &&
    Array.isArray(bars) &&
    isBetween(bars.length, 1, MAX_BARS) &&
    bars.every(isBar) &&
    Array.isArray(sections) &&
    sections.every((s) => isSection(s, bars.length))
  )
}

/** Read the stored text. `damaged` says that some or all of it couldn't be used. */
function parse(text: string | null): { tunes: SavedTune[]; damaged: boolean } {
  if (text === null) return { tunes: [], damaged: false }
  try {
    const stored: unknown = JSON.parse(text)
    if (!isObject(stored) || !Array.isArray(stored.tunes)) return { tunes: [], damaged: true }
    const tunes = stored.tunes.filter(isTune)
    return { tunes, damaged: tunes.length < stored.tunes.length }
  } catch {
    return { tunes: [], damaged: true }
  }
}

/** The saved tunes, by name. Never fails: without storage, there are none. */
export function readTunes(getStorage: GetStorage = browserStorage): { tunes: SavedTune[]; damaged: boolean } {
  try {
    const { tunes, damaged } = parse(getStorage().getItem(STORAGE_KEY))
    return { tunes: tunes.toSorted((a, b) => a.name.localeCompare(b.name)), damaged }
  } catch {
    return { tunes: [], damaged: false }
  }
}

/** Change the stored tunes, starting from what's there now: another tab may have saved some. */
function update(getStorage: GetStorage, edit: (tunes: SavedTune[]) => SavedTune[]): SavedTune[] {
  try {
    const storage = getStorage()
    const text = storage.getItem(STORAGE_KEY)
    const { tunes, damaged } = parse(text)
    if (damaged && text !== null) storage.setItem(DAMAGED_KEY, text)
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, tunes: edit(tunes) }))
  } catch (e) {
    const full = e instanceof DOMException && e.name === 'QuotaExceededError'
    throw new StorageError(
      full
        ? "The browser's storage is full. Delete a tune you don't need and try again."
        : "This browser doesn't let the app store tunes. Private browsing or its privacy settings may be the reason.",
    )
  }
  return readTunes(getStorage).tunes
}

/** Save a tune, replacing the one with the same id. Returns all of them, or throws a StorageError. */
export function putTune(tune: SavedTune, getStorage: GetStorage = browserStorage): SavedTune[] {
  return update(getStorage, (tunes) => [...tunes.filter((t) => t.id !== tune.id), tune])
}

/** Delete a tune. Returns the others, or throws a StorageError. */
export function removeTune(id: string, getStorage: GetStorage = browserStorage): SavedTune[] {
  return update(getStorage, (tunes) => tunes.filter((t) => t.id !== id))
}

// Not crypto.randomUUID(), which is missing when the app is opened over plain HTTP from another device.
export function newTuneId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** What's wrong with a name for a tune, or null if it can be used. `id` is the tune's own, if it has one. */
export function nameProblem(name: string, tunes: SavedTune[], id: string | null): string | null {
  const wanted = name.trim().toLowerCase()
  if (!wanted) return 'Give the tune a name.'
  if (tunes.some((t) => t.id !== id && t.name.toLowerCase() === wanted))
    return 'You already have a tune with this name.'
  return null
}

/** Whether two versions of a tune have the same chords, sections and key. */
export function sameMusic(a: TuneSettings, b: TuneSettings): boolean {
  const music = ({ form, key }: TuneSettings) =>
    JSON.stringify([
      key,
      form.bars.map((bar) => bar.map((c) => [c.symbol, c.beats])),
      form.sections.map((s) => [s.start_bar, s.label]),
    ])
  return music(a) === music(b)
}

/** Whether two versions of a tune are the same in everything that is saved. */
export function sameSettings(a: TuneSettings, b: TuneSettings): boolean {
  return sameMusic(a, b) && a.tempo === b.tempo && a.choruses === b.choruses && a.loop === b.loop
}
