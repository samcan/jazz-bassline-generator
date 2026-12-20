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
  takePicker,
} from './instruments'
import { BASS_TAKES, DRUM_TAKES, bassSampleUrls, drumSampleUrls } from './samples'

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
    const drums = Sampler.instances.slice(BASS_TAKES.length)
    expect(drums.map((s) => s.opts.urls)).toEqual(DRUM_TAKES.map((t) => drumSampleUrls('ogg', t)))
    expect(Sampler.instances[0].opts.urls.Eb1).toBe('bass/rr1/Eb2.ogg')
    expect(Sampler.instances[3].opts.urls.Eb1).toBe('bass/rr4/Eb2.ogg')
  })
})

describe('takePicker', () => {
  it('never picks the same take twice in a row, and uses them all', () => {
    const pick = takePicker(4)
    const picks = Array.from({ length: 400 }, pick)
    for (let i = 1; i < picks.length; i++) expect(picks[i]).not.toBe(picks[i - 1])
    expect(new Set(picks)).toEqual(new Set([0, 1, 2, 3]))
  })

  it('follows the random source, skipping the last take', () => {
    const values = [0, 0, 0.99, 0.99]
    const pick = takePicker(4, () => values.shift()!)
    expect([pick(), pick(), pick(), pick()]).toEqual([0, 1, 3, 2])
  })
})

describe('sampled drums', () => {
  // With this random source, a drum's takes go 1, 2, 1, 2, ...
  async function kit() {
    const k = await loadSampledDrums(output, 'mp3', undefined, () => 0)
    return { k, takes: Sampler.instances }
  }

  it('loads one sampler for each take of the kit', async () => {
    const { k, takes } = await kit()
    expect(k.kind).toBe('samples')
    expect(takes.map((s) => s.opts.urls)).toEqual(DRUM_TAKES.map((t) => drumSampleUrls('mp3', t)))
    for (const s of takes) {
      expect(s.opts.release).toBe(RIDE_CHOKE_RELEASE)
      expect(s.connected).toEqual([output])
    }
  })

  it('plays hat and kick as one-shots with their velocity', async () => {
    const { k, takes } = await kit()
    k.hit('hat', 2, 0.7)
    k.hit('kick', 3, 0.25)
    expect(takes[0].triggerAttack).toHaveBeenCalledWith('E4', 2, 0.7)
    expect(takes[0].triggerAttack).toHaveBeenCalledWith('F4', 3, 0.25)
    for (const s of takes) expect(s.triggerRelease).not.toHaveBeenCalled()
  })

  it('plays the ride and the softer skip sample', async () => {
    const { k, takes } = await kit()
    k.hit('ride', 1, 0.65)
    k.hit('ride', 1.2, 0.5, true)
    expect(takes[0].triggerAttack).toHaveBeenNthCalledWith(1, 'C4', 1, 0.65)
    expect(takes[0].triggerAttack).toHaveBeenNthCalledWith(2, 'D4', 1.2, 0.5)
  })

  it("plays the flourishes' drums as one-shots, without damping the ride", async () => {
    const { k, takes } = await kit()
    const drums = ['kickAccent', 'snare', 'highTom', 'lowTom', 'crash'] as const
    drums.forEach((d, i) => k.hit(d, i, 0.9))
    expect(takes[0].triggerAttack.mock.calls).toEqual([
      ['G4', 0, 0.9],
      ['A4', 1, 0.9],
      ['B4', 2, 0.9],
      ['C5', 3, 0.9],
      ['D5', 4, 0.9],
    ])
    for (const s of takes) expect(s.triggerRelease).not.toHaveBeenCalled()
  })

  it('changes take from one stroke to the next, for each drum on its own', async () => {
    const { k, takes } = await kit()
    k.hit('hat', 1, 0.7)
    k.hit('kick', 1, 0.25)
    k.hit('hat', 2, 0.7)
    expect(takes[0].triggerAttack.mock.calls).toEqual([
      ['E4', 1, 0.7],
      ['F4', 1, 0.25],
    ])
    expect(takes[1].triggerAttack.mock.calls).toEqual([['E4', 2, 0.7]])
  })

  it('damps the ride ringing in every take before each new stroke', async () => {
    const { k, takes } = await kit()
    k.hit('ride', 4, 0.6)
    const attackOrder = takes[0].triggerAttack.mock.invocationCallOrder[0]
    for (const s of takes) {
      expect(s.triggerRelease).toHaveBeenCalledWith(['C4', 'D4'], 4)
      expect(s.triggerRelease.mock.invocationCallOrder[0]).toBeLessThan(attackOrder)
    }
  })

  it('disposes every take', async () => {
    const { k, takes } = await kit()
    k.dispose()
    for (const s of takes) expect(s.dispose).toHaveBeenCalled()
  })

  it('rejects and disposes the other takes if one fails', async () => {
    Sampler.outcome = (urls) => (urls.C4.includes('rr3') ? 'error' : 'load')
    await expect(loadSampledDrums(output, 'mp3')).rejects.toThrow('decode failed')
    for (const s of Sampler.instances) expect(s.dispose).toHaveBeenCalled()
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
    expect(ToneMock.MembraneSynth.instances[0].volume.value).toBe(-23)
    kit.hit('kickAccent', 4, 0.9)
    kit.hit('highTom', 5, 0.8)
    kit.hit('lowTom', 6, 0.8)
    kit.hit('snare', 7, 0.9)
    kit.hit('crash', 8, 0.9)
    const [, accent, toms] = ToneMock.MembraneSynth.instances
    expect(accent.triggerAttackRelease).toHaveBeenCalledWith('C1', '8n', 4, 0.9)
    expect(toms.triggerAttackRelease.mock.calls).toEqual([
      ['A2', '8n', 5, 0.8],
      ['D2', '8n', 6, 0.8],
    ])
    const [, snare, crash] = ToneMock.NoiseSynth.instances
    expect(snare.triggerAttackRelease).toHaveBeenCalledWith('16n', 7, 0.9)
    expect(crash.triggerAttackRelease).toHaveBeenCalledWith(2.5, 8, 0.9)
    kit.dispose()
    for (const s of [...ToneMock.MembraneSynth.instances, ...ToneMock.NoiseSynth.instances])
      expect(s.dispose).toHaveBeenCalled()
    expect(ToneMock.MetalSynth.instances[0].dispose).toHaveBeenCalled()
  })
})
