import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as ToneMock from '../test/toneMock'
import {
  BASS_RELEASE,
  ROOM_REVERB,
  LOAD_TIMEOUT_MS,
  RIDE_CHOKE_RELEASE,
  createSynthBass,
  createSynthDrums,
  loadSampledBass,
  loadSampledDrums,
  loadSampler,
} from './instruments'
import { BASS_TAKES, bassSampleUrls, drumSampleUrls } from './samples'

vi.mock('tone', () => import('../test/toneMock'))

const { Sampler } = ToneMock
const output = { name: 'out' } as never

beforeEach(() => ToneMock.resetToneMock())
afterEach(() => vi.useRealTimers())

describe('drum sound settings (docs/instrument-samples.md)', () => {
  it('lets the ride ring 1 s into the next stroke', () => {
    expect(RIDE_CHOKE_RELEASE).toBe(1.0)
  })

  it('uses the approved room reverb', () => {
    expect(ROOM_REVERB).toEqual({ decay: 2.4, preDelay: 0.02, wet: 0.3 })
  })
})

describe('loadSampler', () => {
  it('resolves with the sampler once its files load', async () => {
    const s = await loadSampler({ C4: 'a.wav' }, { release: 0.3 })
    expect(s).toBe(Sampler.instances[0])
    expect(Sampler.instances[0].opts).toMatchObject({ urls: { C4: 'a.wav' }, baseUrl: '/samples/', release: 0.3 })
  })

  it('rejects and disposes on a load error', async () => {
    Sampler.outcome = () => 'error'
    await expect(loadSampler({ C4: 'a.wav' })).rejects.toThrow('decode failed')
    expect(Sampler.instances[0].dispose).toHaveBeenCalled()
  })

  it('rejects and disposes if loading takes too long', async () => {
    vi.useFakeTimers()
    Sampler.outcome = () => 'hang'
    const p = loadSampler({ C4: 'a.wav' })
    const assertion = expect(p).rejects.toThrow(/Timed out/)
    vi.advanceTimersByTime(LOAD_TIMEOUT_MS)
    await assertion
    expect(Sampler.instances[0].dispose).toHaveBeenCalled()
  })

  it('honors a custom timeout', async () => {
    vi.useFakeTimers()
    Sampler.outcome = () => 'hang'
    const p = loadSampler({ C4: 'a.wav' }, { timeoutMs: 500 })
    const assertion = expect(p).rejects.toThrow('0.5 s')
    vi.advanceTimersByTime(500)
    await assertion
  })
})

describe('sampled bass', () => {
  it('loads a sampler for each take, with a short release', async () => {
    const bass = await loadSampledBass(output, 'mp3')
    expect(bass.kind).toBe('samples')
    expect(Sampler.instances.map((s) => s.opts.urls)).toEqual(BASS_TAKES.map((take) => bassSampleUrls('mp3', take)))
    for (const s of Sampler.instances) {
      expect(s.opts.release).toBe(BASS_RELEASE)
      expect(s.connected).toEqual([output])
    }
    bass.dispose()
    for (const s of Sampler.instances) expect(s.dispose).toHaveBeenCalled()
  })

  it('plays the takes in turn, one for each note', async () => {
    const bass = await loadSampledBass(output, 'mp3')
    for (let i = 0; i < 5; i++) bass.play('F2', '0:1:0', i, 0.9)
    const times = Sampler.instances.map((s) => s.triggerAttackRelease.mock.calls.map((c) => c[2]))
    expect(times).toEqual([[0, 4], [1], [2], [3]])
    expect(Sampler.instances[0].triggerAttackRelease).toHaveBeenCalledWith('F2', '0:1:0', 0, 0.9)
  })

  it('rejects when the bass files fail', async () => {
    Sampler.outcome = () => 'error'
    await expect(loadSampledBass(output, 'mp3')).rejects.toThrow()
  })

  it('rejects and disposes the other takes if one fails', async () => {
    Sampler.outcome = (urls) => (Object.values(urls)[0].includes('rr3') ? 'error' : 'load')
    await expect(loadSampledBass(output, 'mp3')).rejects.toThrow('decode failed')
    for (const s of Sampler.instances) expect(s.dispose).toHaveBeenCalled()
  })
})

describe('sample format', () => {
  it('loads the Ogg Vorbis files when asked to', async () => {
    await loadSampledBass(output, 'ogg')
    await loadSampledDrums(output, 'ogg')
    const drums = Sampler.instances[BASS_TAKES.length]
    expect(drums.opts.urls).toEqual(drumSampleUrls('ogg'))
    expect(Sampler.instances[0].opts.urls.Eb1).toBe('bass/rr1/Eb2.ogg')
    expect(Sampler.instances[3].opts.urls.Eb1).toBe('bass/rr4/Eb2.ogg')
  })
})

describe('sampled drums', () => {
  async function kit() {
    const k = await loadSampledDrums(output, 'mp3')
    return { k, s: Sampler.instances[0] }
  }

  it('loads every drum into one sampler', async () => {
    const { k, s } = await kit()
    expect(k.kind).toBe('samples')
    expect(s.opts.urls).toEqual(drumSampleUrls('mp3'))
    expect(s.opts.release).toBe(RIDE_CHOKE_RELEASE)
    expect(s.connected).toEqual([output])
  })

  it('plays hat and kick as one-shots with their velocity', async () => {
    const { k, s } = await kit()
    k.hit('hat', 2, 0.7)
    k.hit('kick', 3, 0.25)
    expect(s.triggerAttack).toHaveBeenCalledWith('E4', 2, 0.7)
    expect(s.triggerAttack).toHaveBeenCalledWith('F4', 3, 0.25)
    expect(s.triggerRelease).not.toHaveBeenCalled()
  })

  it('plays the ride and the softer skip sample', async () => {
    const { k, s } = await kit()
    k.hit('ride', 1, 0.65)
    k.hit('ride', 1.2, 0.5, true)
    expect(s.triggerAttack).toHaveBeenNthCalledWith(1, 'C4', 1, 0.65)
    expect(s.triggerAttack).toHaveBeenNthCalledWith(2, 'D4', 1.2, 0.5)
  })

  it('damps the previous ride ring before each new stroke', async () => {
    const { k, s } = await kit()
    k.hit('ride', 4, 0.6)
    expect(s.triggerRelease).toHaveBeenCalledWith(['C4', 'D4'], 4)
    const releaseOrder = s.triggerRelease.mock.invocationCallOrder[0]
    const attackOrder = s.triggerAttack.mock.invocationCallOrder[0]
    expect(releaseOrder).toBeLessThan(attackOrder)
  })

  it('rejects when the drum files fail', async () => {
    Sampler.outcome = () => 'error'
    await expect(loadSampledDrums(output, 'mp3')).rejects.toThrow()
  })
})

describe('synth fallbacks', () => {
  it('synth bass plays through a MonoSynth', () => {
    const bass = createSynthBass(output)
    expect(bass.kind).toBe('synth')
    bass.play('A2', '0:1:0', 0.5, 0.8)
    expect(ToneMock.MonoSynth.instances[0].triggerAttackRelease).toHaveBeenCalledWith('A2', '0:1:0', 0.5, 0.8)
  })

  it('synth drums route each drum to its synth', () => {
    const kit = createSynthDrums(output)
    expect(kit.kind).toBe('synth')
    kit.hit('ride', 1, 0.6)
    kit.hit('hat', 2, 0.7)
    kit.hit('kick', 3, 0.2)
    expect(ToneMock.MetalSynth.instances[0].triggerAttackRelease).toHaveBeenCalledWith(330, '8n', 1, 0.6)
    expect(ToneMock.NoiseSynth.instances[0].triggerAttackRelease).toHaveBeenCalledWith('32n', 2, 0.7)
    expect(ToneMock.MembraneSynth.instances[0].triggerAttackRelease).toHaveBeenCalledWith('C1', '8n', 3, 0.2)
    kit.dispose()
    expect(ToneMock.MetalSynth.instances[0].dispose).toHaveBeenCalled()
  })
})
