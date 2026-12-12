import { describe, expect, it, vi } from 'vitest'
import { MAX_ADDED_DELAY_MS, ONSET_THRESHOLD, chooseFormat, onsetMs, type DecodedAudio } from './format'
import { PROBE_ONSET_MS } from './samples'

vi.mock('tone', () => import('../test/toneMock'))

const RATE = 48000

/** Silence for `silentMs`, then a decaying hit; optionally stereo with the hit on the right only. */
function audio(silentMs: number, { stereo = false } = {}): DecodedAudio {
  const pad = Math.round((RATE * silentMs) / 1000)
  const hit = Array.from({ length: 2000 }, (_, i) => 0.8 * Math.exp(-i / 300) * (i % 2 ? -1 : 1))
  const loud = Float32Array.from([...Array(pad).fill(0), ...hit])
  const quiet = new Float32Array(loud.length)
  const channels = stereo ? [quiet, loud] : [loud]
  return {
    sampleRate: RATE,
    length: loud.length,
    numberOfChannels: channels.length,
    getChannelData: (c) => channels[c],
  }
}

describe('onsetMs', () => {
  it('finds the first sample above 5% of the peak', () => {
    expect(ONSET_THRESHOLD).toBe(0.05)
    expect(onsetMs(audio(2))).toBeCloseTo(2, 1)
    expect(onsetMs(audio(27))).toBeCloseTo(27, 1)
  })

  it('looks at every channel', () => {
    expect(onsetMs(audio(10, { stereo: true }))).toBeCloseTo(10, 1)
  })

  it('treats silence as starting at 0', () => {
    const silent = { sampleRate: RATE, length: 10, numberOfChannels: 1, getChannelData: () => new Float32Array(10) }
    expect(onsetMs(silent)).toBe(0)
  })
})

describe('chooseFormat', () => {
  it('decodes the hi-hat MP3 as the probe', async () => {
    const decode = vi.fn(async () => audio(PROBE_ONSET_MS))
    await chooseFormat(decode)
    expect(decode).toHaveBeenCalledWith('/samples/drums/rr1/hihat.mp3')
  })

  it('uses MP3 when it decodes on time', async () => {
    expect(await chooseFormat(async () => audio(2))).toEqual({ format: 'mp3' })
  })

  it('still uses MP3 up to 3 ms late', async () => {
    expect(MAX_ADDED_DELAY_MS).toBe(3)
    expect((await chooseFormat(async () => audio(PROBE_ONSET_MS + 2.9))).format).toBe('mp3')
  })

  it('falls back to Ogg Vorbis when MP3 decodes late (encoder padding not skipped)', async () => {
    expect(await chooseFormat(async () => audio(PROBE_ONSET_MS + 25))).toEqual({
      format: 'ogg',
      reason: 'this browser decodes MP3 25 ms late',
    })
  })

  it("falls back to Ogg Vorbis when MP3 can't be decoded", async () => {
    const choice = await chooseFormat(async () => {
      throw new Error('EncodingError')
    })
    expect(choice).toEqual({ format: 'ogg', reason: "this browser couldn't decode MP3 (EncodingError)" })
  })
})
