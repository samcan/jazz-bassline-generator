// The text of the status line that says which sounds are in use.
import type { SoundStatus } from './audio/engine'
import type { SampleFormat } from './audio/samples'

const FORMAT_NAMES: Record<SampleFormat, string> = { mp3: 'MP3', ogg: 'Ogg Vorbis' }

/** One line describing which sounds are in use. */
export function soundStatusText(status: SoundStatus | null): string {
  if (!status) return 'Loading sounds…'
  if (status.bass === 'samples' && status.drums === 'samples')
    return `Sampled bass & drums (${FORMAT_NAMES[status.format]})`
  if (status.bass === 'synth' && status.drums === 'synth') return "Couldn't load the samples — using synth bass & drums"
  return status.bass === 'synth'
    ? "Couldn't load bass samples — using synth bass"
    : "Couldn't load drum samples — using synth drums"
}
