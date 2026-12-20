import { describe, expect, it } from 'vitest'
import {
  BASS_FILE_OCTAVE_OFFSET,
  BASS_HIGH_MIDI,
  BASS_LOW_MIDI,
  BASS_SAMPLE_NOTES,
  BASS_TAKES,
  DRUM_NOTES,
  DRUM_TAKES,
  FORMAT_PROBE,
  PROBE_ONSET_MS,
  SAMPLE_FORMATS,
  bassSampleUrls,
  drumSampleUrls,
  noteName,
} from './samples'

// Files actually present in public/samples (Vite resolves this at test time).
const present = Object.keys(
  import.meta.glob('../../public/samples/**/*.{wav,flac,mp3,ogg}', { query: '?url', import: 'default', eager: true }),
).map((p) => p.replace('../../public/samples/', ''))

const PCS: Record<string, number> = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 }
const midi = (note: string) => {
  const m = /^([A-G]b?)(\d)$/.exec(note)!
  return 12 * (Number(m[2]) + 1) + PCS[m[1]]
}

describe('bass samples', () => {
  const urls = bassSampleUrls('mp3', 1)
  const notes = BASS_SAMPLE_NOTES.map(midi)

  it('has a sample within a semitone of every note of the walking range E1-G3 (MIDI 28-55)', () => {
    expect([BASS_LOW_MIDI, BASS_HIGH_MIDI]).toEqual([28, 55])
    expect(notes).toHaveLength(10)
    for (let m = BASS_LOW_MIDI; m <= BASS_HIGH_MIDI; m++)
      expect(Math.min(...notes.map((n) => Math.abs(n - m)))).toBeLessThanOrEqual(1)
  })

  it('names notes with flats', () => {
    expect(noteName(28)).toBe('E1')
    expect(noteName(34)).toBe('Bb1')
    expect(noteName(49)).toBe('Db3')
    expect(noteName(55)).toBe('G3')
  })

  it('maps sounding notes to written-pitch files an octave up', () => {
    expect(BASS_FILE_OCTAVE_OFFSET).toBe(1)
    expect(urls.Eb1).toBe('bass/rr1/Eb2.mp3')
    expect(urls.Gb3).toBe('bass/rr1/Gb4.mp3')
    for (const [note, file] of Object.entries(urls)) {
      const written = /bass\/rr1\/(.+)\.mp3$/.exec(file)![1]
      expect(midi(written) - midi(note)).toBe(12)
    }
  })

  it.each(SAMPLE_FORMATS)('has every %s file for four takes, with flat names', (format) => {
    const files = BASS_TAKES.flatMap((take) => Object.values(bassSampleUrls(format, take)))
    expect(new Set(files).size).toBe(40)
    for (const file of files) {
      expect(file).not.toContain('#')
      expect(file.endsWith(`.${format}`)).toBe(true)
      expect(present).toContain(file)
    }
  })
})

describe('drum samples', () => {
  it.each(SAMPLE_FORMATS)('has every %s file', (format) => {
    const files = DRUM_TAKES.flatMap((take) => Object.values(drumSampleUrls(format, take)))
    expect(new Set(files).size).toBe(36)
    for (const file of files) {
      expect(file.endsWith(`.${format}`)).toBe(true)
      expect(present).toContain(file)
    }
  })

  it('puts each drum on its own note, with a folder for each take', () => {
    const notes = Object.values(DRUM_NOTES)
    expect(new Set(notes).size).toBe(9)
    expect(drumSampleUrls('mp3', 2)).toEqual({
      C4: 'drums/rr2/ride.mp3',
      D4: 'drums/rr2/ride-skip.mp3',
      E4: 'drums/rr2/hihat.mp3',
      F4: 'drums/rr2/kick.mp3',
      G4: 'drums/rr2/kick-accent.mp3',
      A4: 'drums/rr2/snare.mp3',
      B4: 'drums/rr2/high-tom.mp3',
      C5: 'drums/rr2/low-tom.mp3',
      D5: 'drums/rr2/crash.mp3',
    })
  })
})

describe('sample formats', () => {
  it('offers MP3 first, then Ogg Vorbis', () => {
    expect(SAMPLE_FORMATS).toEqual(['mp3', 'ogg'])
  })

  it('probes MP3 timing with the hi-hat, which starts 2 ms in', () => {
    expect(FORMAT_PROBE).toBe('drums/rr1/hihat')
    expect(PROBE_ONSET_MS).toBe(2)
    expect(present).toContain(`${FORMAT_PROBE}.mp3`)
  })

  it('has no WAV or FLAC files left', () => {
    expect(present.filter((f) => /\.(wav|flac)$/.test(f))).toEqual([])
  })
})
