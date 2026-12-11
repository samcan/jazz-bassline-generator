import { describe, expect, it } from 'vitest'
import type { SoundStatus } from './audio/engine'
import { soundStatusText } from './soundStatus'

const SAMPLED: SoundStatus = { bass: 'samples', drums: 'samples', format: 'mp3', errors: [] }

describe('soundStatusText', () => {
  it('describes every combination', () => {
    expect(soundStatusText(null)).toBe('Loading sounds…')
    expect(soundStatusText(SAMPLED)).toBe('Sampled bass & drums (MP3)')
    expect(soundStatusText({ ...SAMPLED, format: 'ogg', formatReason: 'late' })).toBe(
      'Sampled bass & drums (Ogg Vorbis)',
    )
    expect(soundStatusText({ bass: 'synth', drums: 'samples', format: 'mp3', errors: ['x'] })).toBe(
      "Couldn't load bass samples — using synth bass",
    )
    expect(soundStatusText({ bass: 'synth', drums: 'synth', format: 'mp3', errors: ['x', 'y'] })).toBe(
      "Couldn't load the samples — using synth bass & drums",
    )
  })
})
