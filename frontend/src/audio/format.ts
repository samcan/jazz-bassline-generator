// Picks the sample format for this browser: MP3 unless it decodes MP3 late.
//
// MP3 encoders add padding at the start of a file. Our MP3s carry a LAME
// header that tells the decoder how much to skip, but a browser that ignores
// it would play every note about 25 ms late. So we decode one MP3 and measure
// where its sound starts; if it's late, or MP3 can't be decoded at all, the
// app loads the Ogg Vorbis copies instead. See docs/instrument-samples.md.
import * as Tone from 'tone'
import { FORMAT_PROBE, PROBE_ONSET_MS, SAMPLE_BASE_URL, type SampleFormat } from './samples'

/** How much later than intended a decoded sound may start and still count as on time. */
export const MAX_ADDED_DELAY_MS = 3
/** Fraction of the peak that counts as the attack (as in scripts/prepare_samples.py). */
export const ONSET_THRESHOLD = 0.05

/** The decoded audio we need: channels of samples at a rate. */
export interface DecodedAudio {
  readonly sampleRate: number
  readonly length: number
  readonly numberOfChannels: number
  getChannelData(channel: number): Float32Array
}

export type Decoder = (url: string) => Promise<DecodedAudio>

export interface FormatChoice {
  format: SampleFormat
  /** Why MP3 wasn't used; absent when it was. */
  reason?: string
}

/** Milliseconds from the start of `audio` to its attack (first sample above 5% of the peak). */
export function onsetMs(audio: DecodedAudio): number {
  const channels = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c))
  let peak = 0
  for (const data of channels) for (const v of data) peak = Math.max(peak, Math.abs(v))
  if (peak === 0) return 0
  const limit = peak * ONSET_THRESHOLD
  for (let i = 0; i < audio.length; i++) {
    for (const data of channels) if (Math.abs(data[i]) > limit) return (i / audio.sampleRate) * 1000
  }
  return 0
}

/** Fetch a file and decode it with the browser's decoder (the one Tone.js uses). */
export const browserDecoder: Decoder = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  return Tone.getContext().decodeAudioData(await res.arrayBuffer())
}

/** Decode the probe MP3 and choose MP3 if it starts on time, otherwise Ogg Vorbis. */
export async function chooseFormat(decode: Decoder = browserDecoder): Promise<FormatChoice> {
  let audio: DecodedAudio
  try {
    audio = await decode(`${SAMPLE_BASE_URL}${FORMAT_PROBE}.mp3`)
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err)
    return { format: 'ogg', reason: `this browser couldn't decode MP3 (${why})` }
  }
  const delay = onsetMs(audio) - PROBE_ONSET_MS
  if (delay > MAX_ADDED_DELAY_MS) {
    return { format: 'ogg', reason: `this browser decodes MP3 ${Math.round(delay)} ms late` }
  }
  return { format: 'mp3' }
}
