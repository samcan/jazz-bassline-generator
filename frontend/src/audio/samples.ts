// Which sample files the app loads, and how they map to notes (pure; no Tone.js).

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

/** Sounding notes we have bass samples for: every semitone of the range, so none are pitch-shifted. */
export const BASS_SAMPLE_NOTES: readonly string[] = Array.from({ length: BASS_HIGH_MIDI - BASS_LOW_MIDI + 1 }, (_, i) =>
  noteName(BASS_LOW_MIDI + i),
)

/** The bass files are named by written pitch, an octave above how they sound. */
export const BASS_FILE_OCTAVE_OFFSET = 1

const NOTE_RE = /^([A-G][b#]?)(-?\d+)$/

function shiftOctave(note: string, octaves: number): string {
  const m = NOTE_RE.exec(note)
  if (!m) throw new Error(`Invalid note: ${note}`)
  return `${m[1]}${Number(m[2]) + octaves}`
}

/** Tone.Sampler url map: sounding note -> file, e.g. { E1: 'bass/E2.mp3', ... }. */
export function bassSampleUrls(format: SampleFormat): Record<string, string> {
  return Object.fromEntries(
    BASS_SAMPLE_NOTES.map((n) => [n, `bass/${shiftOctave(n, BASS_FILE_OCTAVE_OFFSET)}.${format}`]),
  )
}

/**
 * Tone.Sampler url map for the release noises (the finger lifting off the
 * string), one per note: sounding note -> file, e.g. { E1: 'bass/release/E2.mp3', ... }.
 */
export function bassReleaseUrls(format: SampleFormat): Record<string, string> {
  return Object.fromEntries(
    BASS_SAMPLE_NOTES.map((n) => [n, `bass/release/${shiftOctave(n, BASS_FILE_OCTAVE_OFFSET)}.${format}`]),
  )
}

export type DrumSample = 'ride' | 'rideSkip' | 'hat' | 'kick'

/** Each drum's file, without the extension. */
export const DRUM_SAMPLES: Record<DrumSample, string> = {
  ride: 'drums/ride',
  rideSkip: 'drums/ride-skip',
  hat: 'drums/hihat',
  kick: 'drums/kick',
}

/** The drum kit is one Tone.Sampler with each drum on its own note. */
export const DRUM_NOTES: Record<DrumSample, string> = {
  ride: 'C4',
  rideSkip: 'D4',
  hat: 'E4',
  kick: 'F4',
}

/** Tone.Sampler url map for the drum kit: note -> file. */
export function drumSampleUrls(format: SampleFormat): Record<string, string> {
  return Object.fromEntries(
    (Object.keys(DRUM_SAMPLES) as DrumSample[]).map((d) => [DRUM_NOTES[d], `${DRUM_SAMPLES[d]}.${format}`]),
  )
}

/**
 * The file decoded to check this browser's MP3 timing: the hi-hat, a short,
 * sharp hit that starts 2 ms into the file (`PROBE_ONSET_MS`).
 */
export const FORMAT_PROBE = DRUM_SAMPLES.hat
export const PROBE_ONSET_MS = 2
