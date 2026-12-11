import { describe, expect, it } from 'vitest'
import {
  BASS_EXT,
  BASS_FILE_OCTAVE_OFFSET,
  BASS_HIGH_MIDI,
  BASS_LOW_MIDI,
  BASS_SAMPLE_NOTES,
  DRUM_EXT,
  DRUM_NOTES,
  DRUM_SAMPLES,
  bassReleaseUrls,
  bassSampleUrls,
  drumSampleUrls,
  noteName,
} from './samples'

// Files actually present in public/samples (Vite resolves this at test time).
const present = Object.keys(
  import.meta.glob('../../public/samples/**/*.{wav,flac}', { query: '?url', import: 'default', eager: true }),
).map((p) => p.replace('../../public/samples/', ''))

const PCS: Record<string, number> = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 }
const midi = (note: string) => {
  const m = /^([A-G]b?)(\d)$/.exec(note)!
  return 12 * (Number(m[2]) + 1) + PCS[m[1]]
}

describe('bass samples', () => {
  const urls = bassSampleUrls()
  const notes = BASS_SAMPLE_NOTES.map(midi)

  it('has a sample for every semitone of the walking range E1-G3 (MIDI 28-55)', () => {
    expect([BASS_LOW_MIDI, BASS_HIGH_MIDI]).toEqual([28, 55])
    expect(notes).toEqual(Array.from({ length: 28 }, (_, i) => 28 + i))
  })

  it('names notes with flats', () => {
    expect(noteName(28)).toBe('E1')
    expect(noteName(34)).toBe('Bb1')
    expect(noteName(49)).toBe('Db3')
    expect(noteName(55)).toBe('G3')
  })

  it('maps sounding notes to written-pitch files an octave up', () => {
    expect(BASS_FILE_OCTAVE_OFFSET).toBe(1)
    expect(urls.E1).toBe('bass/E2.wav')
    expect(urls.G3).toBe('bass/G4.wav')
    for (const [note, file] of Object.entries(urls)) {
      const written = /bass\/(.+)\.wav$/.exec(file)![1]
      expect(midi(written) - midi(note)).toBe(12)
    }
  })

  it('uses WAV files with flat names that all exist', () => {
    expect(BASS_EXT).toBe('.wav')
    for (const file of Object.values(urls)) {
      expect(file).not.toContain('#')
      expect(file.endsWith('.wav')).toBe(true)
      expect(present).toContain(file)
    }
  })
})

describe('bass release noises', () => {
  it('has one release noise per bass note, in bass/release/, and all exist', () => {
    const notes = bassSampleUrls()
    const releases = bassReleaseUrls()
    expect(Object.keys(releases)).toEqual(Object.keys(notes))
    expect(releases.E1).toBe('bass/release/E2.wav')
    for (const [note, file] of Object.entries(releases)) {
      expect(file).toBe(notes[note].replace('bass/', 'bass/release/'))
      expect(present).toContain(file)
    }
  })
})

describe('drum samples', () => {
  it('uses FLAC files that all exist', () => {
    expect(DRUM_EXT).toBe('.flac')
    for (const file of Object.values(DRUM_SAMPLES)) {
      expect(file.endsWith('.flac')).toBe(true)
      expect(present).toContain(file)
    }
  })

  it('puts each drum on its own note in one sampler', () => {
    const notes = Object.values(DRUM_NOTES)
    expect(new Set(notes).size).toBe(4)
    expect(drumSampleUrls()).toEqual({
      C4: 'drums/ride.flac',
      D4: 'drums/ride-skip.flac',
      E4: 'drums/hihat.flac',
      F4: 'drums/kick.flac',
    })
  })
})
