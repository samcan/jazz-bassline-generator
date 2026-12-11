import { describe, expect, it } from 'vitest'
import {
  BASS_FILE_OCTAVE_OFFSET,
  BASS_HIGH_MIDI,
  BASS_LOW_MIDI,
  BASS_SAMPLE_NOTES,
  DRUM_NOTES,
  DRUM_SAMPLES,
  FORMAT_PROBE,
  PROBE_ONSET_MS,
  SAMPLE_FORMATS,
  bassReleaseUrls,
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
  const urls = bassSampleUrls('mp3')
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
    expect(urls.E1).toBe('bass/E2.mp3')
    expect(urls.G3).toBe('bass/G4.mp3')
    for (const [note, file] of Object.entries(urls)) {
      const written = /bass\/(.+)\.mp3$/.exec(file)![1]
      expect(midi(written) - midi(note)).toBe(12)
    }
  })

  it.each(SAMPLE_FORMATS)('has every %s file, with flat names', (format) => {
    for (const file of Object.values(bassSampleUrls(format))) {
      expect(file).not.toContain('#')
      expect(file.endsWith(`.${format}`)).toBe(true)
      expect(present).toContain(file)
    }
  })
})

describe('bass release noises', () => {
  it('has one release noise per bass note, in bass/release/, and all exist', () => {
    const notes = bassSampleUrls('mp3')
    const releases = bassReleaseUrls('mp3')
    expect(Object.keys(releases)).toEqual(Object.keys(notes))
    expect(releases.E1).toBe('bass/release/E2.mp3')
    for (const [note, file] of Object.entries(releases)) {
      expect(file).toBe(notes[note].replace('bass/', 'bass/release/'))
      expect(present).toContain(file)
    }
    for (const file of Object.values(bassReleaseUrls('ogg'))) expect(present).toContain(file)
  })
})

describe('drum samples', () => {
  it.each(SAMPLE_FORMATS)('has every %s file', (format) => {
    for (const file of Object.values(drumSampleUrls(format))) {
      expect(file.endsWith(`.${format}`)).toBe(true)
      expect(present).toContain(file)
    }
  })

  it('puts each drum on its own note in one sampler', () => {
    const notes = Object.values(DRUM_NOTES)
    expect(new Set(notes).size).toBe(4)
    expect(drumSampleUrls('mp3')).toEqual({
      C4: 'drums/ride.mp3',
      D4: 'drums/ride-skip.mp3',
      E4: 'drums/hihat.mp3',
      F4: 'drums/kick.mp3',
    })
    expect(DRUM_SAMPLES.kick).toBe('drums/kick')
  })
})

describe('sample formats', () => {
  it('offers MP3 first, then Ogg Vorbis', () => {
    expect(SAMPLE_FORMATS).toEqual(['mp3', 'ogg'])
  })

  it('probes MP3 timing with the hi-hat, which starts 2 ms in', () => {
    expect(FORMAT_PROBE).toBe('drums/hihat')
    expect(PROBE_ONSET_MS).toBe(2)
    expect(present).toContain(`${FORMAT_PROBE}.mp3`)
  })

  it('has no WAV or FLAC files left', () => {
    expect(present.filter((f) => /\.(wav|flac)$/.test(f))).toEqual([])
  })
})
