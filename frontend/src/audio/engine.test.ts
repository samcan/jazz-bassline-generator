import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bassline, BasslineRequest } from '../api'
import * as ToneMock from '../test/toneMock'
import { AudioEngine } from './engine'

vi.mock('tone', () => import('../test/toneMock'))

const { transport, Part, Volume, MonoSynth } = ToneMock

function bassline(formBars = 12, choruses = 1): Bassline {
  const notes = []
  for (let c = 0; c < choruses; c++)
    for (let bar = 0; bar < formBars; bar++)
      for (let beat = 0; beat < 4; beat++) notes.push({ chorus: c, bar, beat, midi: 41, duration_beats: 1 })
  return { preset_id: 'blues-f', key: 'F', seed: 1, beats_per_bar: 4, form_bars: formBars, choruses, notes }
}

function makeFetcher() {
  return vi.fn(async (req: BasslineRequest) => bassline(12, req.choruses))
}

const flush = () => new Promise((r) => setTimeout(r, 0))

const baseOpts = { presetId: 'blues-f', key: 'F', tempo: 180, choruses: 2, loop: false }

beforeEach(() => ToneMock.resetToneMock())

describe('AudioEngine.play (fixed choruses)', () => {
  it('starts audio, fetches all choruses and schedules every part', async () => {
    const fetcher = makeFetcher()
    const engine = new AudioEngine(fetcher)
    await engine.play(baseOpts)

    expect(ToneMock.start).toHaveBeenCalled()
    expect(fetcher).toHaveBeenCalledWith({ presetId: 'blues-f', key: 'F', choruses: 2 })
    expect(transport.bpm.value).toBe(180)
    expect(transport.swing).toBeCloseTo(0.6)
    expect(transport.start).toHaveBeenCalled()
    expect(engine.playing).toBe(true)

    const [countIn, drums, bass] = Part.instances
    expect(countIn.events).toHaveLength(4)
    expect(drums.loop).toBe(true)
    expect(drums.start).toHaveBeenCalledWith('1:0:0')
    expect(drums.stop).toHaveBeenCalledWith('25:0:0')
    expect(bass.events).toHaveLength(96)
    expect((bass.events[0] as { time: string }).time).toBe('1:0:0')
    expect((bass.events[95] as { time: string }).time).toBe('24:3:0')
  })

  it('stops itself and calls onEnd after the last chorus', async () => {
    const onEnd = vi.fn()
    const engine = new AudioEngine(makeFetcher())
    await engine.play({ ...baseOpts, onEnd })
    const [cb, time] = transport.scheduleOnce.mock.calls[0]
    expect(time).toBe('25:0:0')
    cb(0)
    expect(onEnd).toHaveBeenCalled()
    expect(engine.playing).toBe(false)
  })

  it('plays bass notes through the synth', async () => {
    const engine = new AudioEngine(makeFetcher())
    await engine.play(baseOpts)
    const bass = Part.instances[2]
    bass.callback(1.5, bass.events[0])
    expect(MonoSynth.instances[0].triggerAttackRelease).toHaveBeenCalledWith('F2', '0:1:0', 1.5, 0.9)
  })
})

describe('AudioEngine.play (loop forever)', () => {
  it('fetches one chorus at a time and schedules the next ahead of time', async () => {
    const fetcher = makeFetcher()
    const engine = new AudioEngine(fetcher)
    await engine.play({ ...baseOpts, loop: true })

    expect(fetcher).toHaveBeenCalledWith({ presetId: 'blues-f', key: 'F', choruses: 1 })
    expect(Part.instances[1].stop).not.toHaveBeenCalled() // drums keep looping

    const [prefetch, time] = transport.scheduleOnce.mock.calls[0]
    expect(time).toBe('7:0:0')
    prefetch(0)
    await flush()

    expect(fetcher).toHaveBeenCalledTimes(2)
    const next = Part.instances[3]
    expect((next.events[0] as { time: string }).time).toBe('13:0:0')
    expect(transport.scheduleOnce.mock.calls[1][1]).toBe('19:0:0')

    // Third chorus frees the first one.
    transport.scheduleOnce.mock.calls[1][0](0)
    await flush()
    expect(Part.instances[2].dispose).toHaveBeenCalled()
    expect((Part.instances[4].events[0] as { time: string }).time).toBe('25:0:0')
  })

  it('reports fetch errors for later choruses', async () => {
    const fetcher = makeFetcher()
    const onError = vi.fn()
    const engine = new AudioEngine(fetcher)
    await engine.play({ ...baseOpts, loop: true, onError })
    fetcher.mockRejectedValueOnce(new Error('offline'))
    transport.scheduleOnce.mock.calls[0][0](0)
    await flush()
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'offline' }))
  })
})

describe('AudioEngine controls', () => {
  it('setTempo updates the transport live', () => {
    const engine = new AudioEngine(makeFetcher())
    engine.setTempo(240)
    expect(transport.bpm.value).toBe(240)
    expect(engine.getTempo()).toBe(240)
  })

  it('applies volume and mute to the bass and drum Volume nodes', async () => {
    const engine = new AudioEngine(makeFetcher())
    engine.setVolume('bass', 0.5) // before init: remembered
    await engine.play(baseOpts)
    const [bassVol, drumVol] = Volume.instances
    expect(bassVol.volume.value).toBeCloseTo(20 * Math.log10(0.5))

    engine.setVolume('drums', 0.25)
    expect(drumVol.volume.value).toBeCloseTo(20 * Math.log10(0.25))

    engine.setMute('bass', true)
    expect(bassVol.mute).toBe(true)
    expect(drumVol.mute).toBe(false)
    engine.setMute('drums', true)
    expect(drumVol.mute).toBe(true)
  })

  it('clamps volume and handles zero', async () => {
    const engine = new AudioEngine(makeFetcher())
    await engine.play(baseOpts)
    engine.setVolume('bass', 0)
    expect(Number.isFinite(Volume.instances[0].volume.value)).toBe(true)
    engine.setVolume('bass', 5)
    expect(Volume.instances[0].volume.value).toBeCloseTo(0)
  })

  it('stop clears the transport and disposes parts', async () => {
    const engine = new AudioEngine(makeFetcher())
    await engine.play(baseOpts)
    const parts = [...Part.instances]
    engine.stop()
    expect(transport.stop).toHaveBeenCalled()
    expect(transport.cancel).toHaveBeenCalled()
    parts.forEach((p) => expect(p.dispose).toHaveBeenCalled())
    expect(engine.playing).toBe(false)
  })

  it('does not start if stopped while the bassline is loading', async () => {
    let resolve!: (b: Bassline) => void
    const fetcher = vi.fn(() => new Promise<Bassline>((r) => (resolve = r)))
    const engine = new AudioEngine(fetcher)
    const playing = engine.play(baseOpts)
    await flush()
    engine.stop()
    resolve(bassline())
    await playing
    expect(Part.instances).toHaveLength(0)
    expect(transport.start).not.toHaveBeenCalled()
    expect(engine.playing).toBe(false)
  })

  it('creates audio nodes only once across plays', async () => {
    const engine = new AudioEngine(makeFetcher())
    await engine.play(baseOpts)
    await engine.play(baseOpts)
    expect(Volume.instances).toHaveLength(2)
    expect(MonoSynth.instances).toHaveLength(1)
  })
})

describe('AudioEngine defaults', () => {
  it('starts at 120 BPM', () => {
    expect(new AudioEngine(makeFetcher()).getTempo()).toBe(120)
  })
})
