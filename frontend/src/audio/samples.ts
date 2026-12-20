// Which sample files the app loads, and how they map to notes (pure; no Tone.js).
import type { Drum } from './schedule'

export const SAMPLE_BASE_URL = '/samples/'

/**
 * Every sample exists in two encodings. The app loads MP3, or Ogg Vorbis if
 * this browser decodes MP3 late or not at all (see format.ts).
 */
export type SampleFormat = 'mp3' | 'ogg'
export const SAMPLE_FORMATS: readonly SampleFormat[] = ['mp3', 'ogg']

const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const

/** MIDI number -> note name with flats, e.g. 28 -> 'E1'. */
export function noteName(midi: number): string {
  return `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`
}

/** Lowest and highest sounding notes of the walking range: E1 (open E) to G3. */
export const BASS_LOW_MIDI = 28
export const BASS_HIGH_MIDI = 55

/**
 * Sounding notes we have bass samples for: every third semitone, Eb1 to Gb3.
 * Tone.Sampler plays the notes in between by shifting the nearest one a semitone.
 */
export const BASS_SAMPLE_NOTES: readonly string[] = Array.from({ length: 10 }, (_, i) => noteName(27 + 3 * i))

/** Recordings of every note, played in turn so that a repeated note doesn't sound identical. */
export const BASS_TAKES: readonly number[] = [1, 2, 3, 4]

/** The bass files are named by written pitch, an octave above how they sound. */
export const BASS_FILE_OCTAVE_OFFSET = 1

const NOTE_RE = /^([A-G][b#]?)(-?\d+)$/

function shiftOctave(note: string, octaves: number): string {
  const m = NOTE_RE.exec(note)
  if (!m) throw new Error(`Invalid note: ${note}`)
  return `${m[1]}${Number(m[2]) + octaves}`
}

/** Tone.Sampler url map for one take: sounding note -> file, e.g. { Eb1: 'bass/rr1/Eb2.mp3', ... }. */
export function bassSampleUrls(format: SampleFormat, take: number): Record<string, string> {
  return Object.fromEntries(
    BASS_SAMPLE_NOTES.map((n) => [n, `bass/rr${take}/${shiftOctave(n, BASS_FILE_OCTAVE_OFFSET)}.${format}`]),
  )
}

export type DrumSample = Drum | 'rideSkip'

/** Recordings of every hit. Each is a blend of the same five mics. */
export const DRUM_TAKES: readonly number[] = [1, 2, 3, 4]

/** Each drum's file within its take's folder, without the extension. */
export const DRUM_SAMPLES: Record<DrumSample, string> = {
  ride: 'ride',
  rideSkip: 'ride-skip',
  hat: 'hihat',
  kick: 'kick',
  kickAccent: 'kick-accent',
  snare: 'snare',
  highTom: 'high-tom',
  lowTom: 'low-tom',
  crash: 'crash',
}

/** Each take of the kit is one Tone.Sampler with each drum on its own note. */
export const DRUM_NOTES: Record<DrumSample, string> = {
  ride: 'C4',
  rideSkip: 'D4',
  hat: 'E4',
  kick: 'F4',
  kickAccent: 'G4',
  snare: 'A4',
  highTom: 'B4',
  lowTom: 'C5',
  crash: 'D5',
}

/** Tone.Sampler url map for one take of the drum kit: note -> file, e.g. { C4: 'drums/rr1/ride.mp3', ... }. */
export function drumSampleUrls(format: SampleFormat, take: number): Record<string, string> {
  return Object.fromEntries(
    (Object.keys(DRUM_SAMPLES) as DrumSample[]).map((d) => [
      DRUM_NOTES[d],
      `drums/rr${take}/${DRUM_SAMPLES[d]}.${format}`,
    ]),
  )
}

/**
 * The file decoded to check this browser's MP3 timing: the hi-hat, a short,
 * sharp hit that starts at most 2 ms into the file (`PROBE_ONSET_MS`).
 */
export const FORMAT_PROBE = `drums/rr1/${DRUM_SAMPLES.hat}`
export const PROBE_ONSET_MS = 2
