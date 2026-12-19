import { beforeEach, describe, expect, it } from 'vitest'
import {
  DAMAGED_KEY,
  STORAGE_KEY,
  StorageError,
  nameProblem,
  newTuneId,
  putTune,
  readTunes,
  removeTune,
  sameMusic,
  sameSettings,
  type SavedTune,
} from './storage'

const tune = (id: string, name: string, more: Partial<SavedTune> = {}): SavedTune => ({
  id,
  name,
  form: {
    bars: [
      [
        { symbol: 'Cm9', beats: 2 },
        { symbol: 'F13', beats: 2 },
      ],
      [{ symbol: null, beats: 4 }],
    ],
    sections: [{ label: 'A', start_bar: 0 }],
  },
  key: 'Bb',
  tempo: 140,
  choruses: 4,
  loop: true,
  ...more,
})
const names = (tunes: SavedTune[]) => tunes.map((t) => t.name)
const store = (tunes: unknown) => localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, tunes }))

/** Storage that fails on writing, as a full one does. */
const failing = (error: Error) => () =>
  ({
    getItem: (k: string) => localStorage.getItem(k),
    setItem: () => {
      throw error
    },
  }) as unknown as Storage
const blocked = () => {
  throw new DOMException('denied', 'SecurityError')
}

beforeEach(() => localStorage.clear())

describe('saving and reading tunes', () => {
  it('starts with none', () => {
    expect(readTunes()).toEqual({ tunes: [], damaged: false })
  })

  it('gives back exactly what was saved, sorted by name', () => {
    const b = tune('1', 'Blue Bossa')
    const a = tune('2', 'afternoon', { key: 'F', loop: false })
    putTune(b)
    expect(putTune(a)).toEqual([a, b])
    expect(readTunes().tunes).toEqual([a, b])
  })

  it('replaces the tune with the same id', () => {
    putTune(tune('1', 'One'))
    putTune(tune('2', 'Two'))
    expect(names(putTune(tune('1', 'Three', { tempo: 90 })))).toEqual(['Three', 'Two'])
    expect(readTunes().tunes[0].tempo).toBe(90)
  })

  it('deletes a tune and keeps the others', () => {
    putTune(tune('1', 'One'))
    putTune(tune('2', 'Two'))
    expect(names(removeTune('1'))).toEqual(['Two'])
    expect(names(removeTune('nope'))).toEqual(['Two'])
  })

  it('keeps tunes that another tab saved in the meantime', () => {
    putTune(tune('1', 'One'))
    store([tune('1', 'One'), tune('9', 'From another tab')])
    expect(names(putTune(tune('2', 'Two')))).toEqual(['From another tab', 'One', 'Two'])
  })
})

describe('storage that fails', () => {
  it('says when the storage is full, leaving the saved tunes alone', () => {
    putTune(tune('1', 'One'))
    const full = failing(new DOMException('full', 'QuotaExceededError'))
    expect(() => putTune(tune('2', 'Two'), full)).toThrow(StorageError)
    expect(() => putTune(tune('2', 'Two'), full)).toThrow(/storage is full/)
    expect(names(readTunes().tunes)).toEqual(['One'])
  })

  it('has no tunes when the storage is blocked, and says so when saving', () => {
    expect(readTunes(blocked)).toEqual({ tunes: [], damaged: false })
    expect(() => putTune(tune('1', 'One'), blocked)).toThrow(/doesn't let the app store tunes/)
    expect(() => removeTune('1', blocked)).toThrow(StorageError)
  })
})

describe('damaged data', () => {
  it.each(['not json', '[]', 'null', '{"tunes": 3}'])('reads %s as no tunes', (text) => {
    localStorage.setItem(STORAGE_KEY, text)
    expect(readTunes()).toEqual({ tunes: [], damaged: true })
  })

  const good = tune('1', 'Good')
  it.each<[string, unknown]>([
    ['no name', { ...good, name: ' ' }],
    ['an unknown key', { ...good, key: 'H' }],
    ['a tempo out of range', { ...good, tempo: 5000 }],
    ['no choruses', { ...good, choruses: 0 }],
    ['loop as text', { ...good, loop: 'yes' }],
    ['no form', { ...good, form: undefined }],
    ['no bars', { ...good, form: { bars: [], sections: [] } }],
    ['65 bars', { ...good, form: { bars: Array(65).fill([{ symbol: 'C', beats: 4 }]), sections: [] } }],
    ['a bar too short', { ...good, form: { bars: [[{ symbol: 'C', beats: 2 }]], sections: [] } }],
    ['a symbol that is not a chord', { ...good, form: { bars: [[{ symbol: 'H7', beats: 4 }]], sections: [] } }],
    ['a section past the end', { ...good, form: { ...good.form, sections: [{ label: 'A', start_bar: 2 }] } }],
    ['something else', 'a string'],
  ])('leaves out a tune with %s', (_what, bad) => {
    store([bad, good])
    expect(readTunes()).toEqual({ tunes: [good], damaged: true })
  })

  it('keeps a copy of the damaged text before saving over it', () => {
    localStorage.setItem(STORAGE_KEY, 'not json')
    putTune(good)
    expect(localStorage.getItem(DAMAGED_KEY)).toBe('not json')
    expect(readTunes()).toEqual({ tunes: [good], damaged: false })
    putTune(tune('2', 'Two'))
    expect(localStorage.getItem(DAMAGED_KEY)).toBe('not json') // not replaced by good data
  })
})

describe('names and ids', () => {
  const tunes = [tune('1', 'Blue Bossa')]
  it('needs a name that no other tune has', () => {
    expect(nameProblem('  ', tunes, null)).toMatch(/Give the tune a name/)
    expect(nameProblem('blue bossa ', tunes, null)).toMatch(/already have/)
    expect(nameProblem('Blue Bossa', tunes, '1')).toBeNull() // its own name
    expect(nameProblem('Solar', tunes, null)).toBeNull()
  })

  it('makes different ids', () => {
    expect(new Set(Array.from({ length: 50 }, newTuneId)).size).toBe(50)
  })
})

describe('comparing versions', () => {
  const saved = tune('1', 'One')
  it('finds changes to the music and to the other settings', () => {
    expect(sameSettings(saved, tune('2', 'Other name'))).toBe(true)
    expect(sameMusic(saved, { ...saved, tempo: 90 })).toBe(true)
    expect(sameSettings(saved, { ...saved, tempo: 90 })).toBe(false)
    expect(sameSettings(saved, { ...saved, loop: false })).toBe(false)
    expect(sameSettings(saved, { ...saved, choruses: 1 })).toBe(false)
    expect(sameMusic(saved, { ...saved, key: 'F' })).toBe(false)
    expect(sameMusic(saved, { ...saved, form: { ...saved.form, sections: [] } })).toBe(false)
    expect(sameMusic(saved, { ...saved, form: { ...saved.form, bars: [saved.form.bars[0]] } })).toBe(false)
  })
})
