import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bassline, BasslineRequest } from '../api'
import * as ToneMock from '../test/toneMock'
import { AudioEngine } from './engine'
import { chooseFormat } from './format'
import { ROOM_REVERB } from './instruments'
import { CHORUS_FILLS, ENDINGS, GROOVE, scheduleDrums, type DrumBar, type DrumHit } from './schedule'

vi.mock('tone', () => import('../test/toneMock'))
vi.mock('./format', () => ({ chooseFormat: vi.fn(async () => ({ format: 'mp3' })) }))

const { transport, draw, Part, Volume, MonoSynth, MetalSynth, Sampler, Reverb } = ToneMock

const bassSampler = () => Sampler.instances.find((s) => 'Eb1' in s.opts.urls)!
const drumSamplers = () => Sampler.instances.filter((s) => 'C4' in s.opts.urls)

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

beforeEach(() => {
  ToneMock.resetToneMock()
  vi.mocked(chooseFormat).mockClear()
})

describe('AudioEngine.play (fixed choruses)', () => {
  it('starts audio, fetches all choruses and schedules every part', async () => {
    const fetcher = makeFetcher()
    const engine = new AudioEngine(fetcher)
    await engine.play(baseOpts)

    expect(ToneMock.start).toHaveBeenCalled()
    expect(fetcher).toHaveBeenCalledWith({ presetId: 'blues-f', key: 'F', choruses: 2, ending: true })
    expect(transport.bpm.value).toBe(180)
    expect(transport.swing).toBe(0) // the drums' swing is written into their times
    expect(transport.start).toHaveBeenCalled()
    expect(engine.playing).toBe(true)

    const [countIn, drums, bass] = Part.instances
    expect(countIn.events).toHaveLength(4)
    expect(drums.start).toHaveBeenCalledWith(0)
    expect((drums.events[0] as DrumHit).time).toBe('1:0:0')
    expect((drums.events.at(-1) as DrumHit).time).toBe('24:3:0')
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

  it('plays bass notes through the bass sampler', async () => {
    const engine = new AudioEngine(makeFetcher())
    await engine.play(baseOpts)
    const bass = Part.instances[2]
    bass.callback(1.5, bass.events[0])
    expect(bassSampler().triggerAttackRelease).toHaveBeenCalledWith('F2', '0:1:0', 1.5, 0.9)
    expect(MonoSynth.instances).toHaveLength(0)
  })

  it('plays drum hits through the drum sampler, passing skip notes', async () => {
    const engine = new AudioEngine(makeFetcher())
    await engine.play(baseOpts)
    const [countIn, drums] = Part.instances
    countIn.callback(0.1, countIn.events[0])
    const skip = drums.events.find((e) => (e as { skip?: boolean }).skip)!
    drums.callback(2, skip)
    // Each hit plays on one take, picked at random.
    const hits = drumSamplers().flatMap((s) => s.triggerAttack.mock.calls)
    expect(hits).toHaveLength(2)
    expect(hits).toContainEqual(['E4', 0.1, 0.9]) // hat click
    expect(hits).toContainEqual(['D4', 2, 0.5]) // ride-skip sample
  })
})

describe('AudioEngine drum flourishes', () => {
  /** Which of `bars` a part plays in a chorus's last bar: its index, or -1. */
  const lastBar = (part: ToneMock.Part, bars: readonly DrumBar[], chorus: number, formBars = 12) => {
    const bar = 1 + (chorus + 1) * formBars - 1
    const played = (part.events as DrumHit[]).filter((h) => h.time.startsWith(`${bar}:`))
    return bars.findIndex((b) => JSON.stringify(scheduleDrums(b, 1, 0, bar)) === JSON.stringify(played))
  }
  const customBars = (n: number) => Array(n).fill([{ symbol: 'F7', beats: 4 }])
  const shortFetcher = (n: number) => vi.fn(async (req: BasslineRequest) => bassline(n, req.choruses))

  it('plays a fill at the end of every chorus but the last, which gets an ending', async () => {
    await new AudioEngine(makeFetcher()).play({ ...baseOpts, choruses: 20 })
    const drums = Part.instances[1]
    const fills = Array.from({ length: 19 }, (_, c) => lastBar(drums, CHORUS_FILLS, c))
    expect(fills).not.toContain(-1)
    for (let i = 1; i < fills.length; i++) expect(fills[i]).not.toBe(fills[i - 1])
    expect(lastBar(drums, CHORUS_FILLS, 19)).toBe(-1)
    expect(lastBar(drums, ENDINGS, 19)).not.toBe(-1)
    const crashes = (drums.events as DrumHit[]).filter((h) => h.drum === 'crash')
    expect(crashes.map((h) => h.time)).toEqual(['240:3:0']) // beat 4 of the last bar
  })

  it('plays only the ending when there is one chorus', async () => {
    await new AudioEngine(makeFetcher(), () => 0).play({ ...baseOpts, choruses: 1 })
    const groove = scheduleDrums(ENDINGS[0], 12, 0)
    expect(Part.instances[1].events).toEqual(groove)
  })

  it('changes the ending from one play to the next', async () => {
    const engine = new AudioEngine(makeFetcher(), () => 0)
    await engine.play({ ...baseOpts, choruses: 1 })
    await engine.play({ ...baseOpts, choruses: 1 })
    expect(lastBar(Part.instances[1], ENDINGS, 0)).toBe(0)
    expect(lastBar(Part.instances[4], ENDINGS, 0)).toBe(1)
  })

  it('gives a tune shorter than 4 bars only the ending', async () => {
    await new AudioEngine(shortFetcher(3)).play({ ...baseOpts, presetId: 'custom', bars: customBars(3), choruses: 3 })
    const drums = Part.instances[1]
    expect([0, 1].map((c) => lastBar(drums, [GROOVE], c, 3))).toEqual([0, 0])
    expect(lastBar(drums, ENDINGS, 2, 3)).not.toBe(-1)
  })

  it('fills a 4-bar tune', async () => {
    await new AudioEngine(shortFetcher(4)).play({ ...baseOpts, presetId: 'custom', bars: customBars(4) })
    expect(lastBar(Part.instances[1], CHORUS_FILLS, 0, 4)).not.toBe(-1)
  })

  it('loops with a fill in every chorus and never an ending, without waiting for the notes', async () => {
    const fetcher = makeFetcher()
    await new AudioEngine(fetcher).play({ ...baseOpts, loop: true })
    const [next, interval, start] = transport.scheduleRepeat.mock.calls[0]
    expect([interval, start]).toEqual(['12m', '7:0:0'])
    next(0)
    next(0)
    expect(fetcher).toHaveBeenCalledTimes(1) // no new notes were needed
    const [, first, , second, third] = Part.instances
    const fills = [first, second, third].map((part, c) => lastBar(part, CHORUS_FILLS, c))
    expect(fills).not.toContain(-1)
    expect(fills[1]).not.toBe(fills[0])
    expect(fills[2]).not.toBe(fills[1])
    expect((third.events[0] as DrumHit).time).toBe('25:0:0')
    expect([first, second, third].flatMap((p) => p.events as DrumHit[]).some((h) => h.drum === 'crash')).toBe(false)
    // The first chorus is freed once the second one is playing.
    expect(first.dispose).toHaveBeenCalled()
    expect(second.dispose).not.toHaveBeenCalled()
  })

  it('loops a very short tune several choruses at a time, with no fills', async () => {
    await new AudioEngine(shortFetcher(3)).play({ ...baseOpts, presetId: 'custom', bars: customBars(3), loop: true })
    const [next, interval, start] = transport.scheduleRepeat.mock.calls[0]
    expect([interval, start]).toEqual(['9m', '5:0:0'])
    next(0)
    const [, first, , second] = Part.instances
    expect([0, 1, 2].map((c) => lastBar(first, [GROOVE], c, 3))).toEqual([0, 0, 0])
    expect((second.events[0] as DrumHit).time).toBe('10:0:0')
  })

  it('schedules no more drums after stop', async () => {
    const engine = new AudioEngine(makeFetcher())
    await engine.play({ ...baseOpts, loop: true })
    const drums = Part.instances[1]
    engine.stop() // also in the middle of a fill: its hits are all in the part
    expect(drums.dispose).toHaveBeenCalled()
    const parts = Part.instances.length
    transport.scheduleRepeat.mock.calls[0][0](0)
    expect(Part.instances).toHaveLength(parts)
  })
})

describe('AudioEngine.play (ending)', () => {
  it('asks for an ending of a custom tune too', async () => {
    const fetcher = makeFetcher()
    const bars = Array(12).fill([{ symbol: 'F7', beats: 4 }])
    await new AudioEngine(fetcher).play({ ...baseOpts, presetId: 'custom', bars })
    expect(fetcher.mock.calls).toEqual([[{ presetId: 'custom', bars, key: 'F', choruses: 2, ending: true }]])
  })
})

describe('AudioEngine.play (loop forever)', () => {
  it('fetches one chorus at a time and schedules the next ahead of time', async () => {
    const fetcher = makeFetcher()
    const engine = new AudioEngine(fetcher)
    await engine.play({ ...baseOpts, loop: true })

    expect(fetcher).toHaveBeenCalledWith({ presetId: 'blues-f', key: 'F', choruses: 1, ending: false })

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

  it('asks for the bars of a custom tune in every chorus', async () => {
    const fetcher = makeFetcher()
    const engine = new AudioEngine(fetcher)
    const bars = Array(12).fill([{ symbol: 'F7', beats: 4 }])
    await engine.play({ ...baseOpts, presetId: 'custom', bars, loop: true })
    transport.scheduleOnce.mock.calls[0][0](0)
    await flush()
    const request = { presetId: 'custom', bars, key: 'F', choruses: 1 }
    expect(fetcher.mock.calls).toEqual([[{ ...request, ending: false }], [request]])
  })

  it('never asks for an ending, in any chorus', async () => {
    const fetcher = makeFetcher()
    const engine = new AudioEngine(fetcher)
    await engine.play({ ...baseOpts, loop: true })
    for (const i of [0, 1]) {
      transport.scheduleOnce.mock.calls[i][0](0)
      await flush()
    }
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(fetcher.mock.calls.some(([req]) => req.ending)).toBe(false)
  })

  it('fetches several choruses at a time of a very short tune', async () => {
    const fetcher = vi.fn(async (req: BasslineRequest) => bassline(3, req.choruses))
    const engine = new AudioEngine(fetcher)
    const bars = Array(3).fill([{ symbol: 'F7', beats: 4 }])
    await engine.play({ ...baseOpts, presetId: 'custom', bars, loop: true })
    const start = (i: number) => (Part.instances[i].events[0] as { time: string }).time
    expect(fetcher.mock.lastCall![0].choruses).toBe(3) // 9 bars
    expect(Part.instances[2].events).toHaveLength(36)
    expect(transport.scheduleOnce.mock.calls[0][1]).toBe('5:0:0') // halfway through them

    transport.scheduleOnce.mock.calls[0][0](0)
    await flush()
    expect(fetcher.mock.lastCall![0].choruses).toBe(3)
    expect(start(3)).toBe('10:0:0')
    expect(transport.scheduleOnce.mock.calls[1][1]).toBe('14:0:0')

    transport.scheduleOnce.mock.calls[1][0](0)
    await flush()
    expect(Part.instances[2].dispose).toHaveBeenCalled()
    expect(start(4)).toBe('19:0:0')
  })

  it('sends only the first request through sendFirst', async () => {
    const fetcher = makeFetcher()
    const engine = new AudioEngine(fetcher)
    let sent = 0
    const sendFirst = <T>(request: () => Promise<T>) => {
      sent++
      return request()
    }
    await engine.play({ ...baseOpts, loop: true, sendFirst })
    expect(sent).toBe(1)
    expect(fetcher).toHaveBeenCalledTimes(1)
    transport.scheduleOnce.mock.calls[0][0](0)
    await flush()
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(sent).toBe(1)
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
    expect(Sampler.instances).toHaveLength(8) // four bass takes, four drum takes
    expect(Reverb.instances).toHaveLength(2)
  })
})

describe('AudioEngine.preload', () => {
  it('loads both sampled instruments once and caches the result', async () => {
    const engine = new AudioEngine(makeFetcher())
    const a = engine.preload()
    const b = engine.preload()
    expect(a).toBe(b)
    expect(await a).toEqual({ bass: 'samples', drums: 'samples', format: 'mp3', errors: [] })
    expect(chooseFormat).toHaveBeenCalledTimes(1)
    expect(bassSampler().opts.urls.Eb1).toBe('bass/rr1/Eb2.mp3')
    expect(drumSamplers().map((s) => s.opts.urls.C4)).toEqual([
      'drums/rr1/ride.mp3',
      'drums/rr2/ride.mp3',
      'drums/rr3/ride.mp3',
      'drums/rr4/ride.mp3',
    ])
    expect(Sampler.instances).toHaveLength(8) // four bass takes, four drum takes
    expect(bassSampler().connected).toEqual([Reverb.instances[0]])
    for (const s of drumSamplers()) expect(s.connected).toEqual([Reverb.instances[1]])
  })

  it('sends bass and drums through the same room reverb settings into their volumes', async () => {
    const engine = new AudioEngine(makeFetcher())
    await engine.preload()
    const [bassReverb, drumReverb] = Reverb.instances
    expect(Reverb.instances).toHaveLength(2)
    expect(bassReverb.opts).toEqual(ROOM_REVERB)
    expect(drumReverb.opts).toEqual(ROOM_REVERB)
    expect(bassReverb.connected).toEqual([Volume.instances[0]])
    expect(drumReverb.connected).toEqual([Volume.instances[1]])
  })

  it('loads the Ogg Vorbis samples when the browser decodes MP3 late', async () => {
    vi.mocked(chooseFormat).mockResolvedValueOnce({ format: 'ogg', reason: 'this browser decodes MP3 25 ms late' })
    const status = await new AudioEngine(makeFetcher()).preload()
    expect(status).toEqual({
      bass: 'samples',
      drums: 'samples',
      format: 'ogg',
      formatReason: 'this browser decodes MP3 25 ms late',
      errors: [],
    })
    expect(Sampler.instances.map((s) => Object.values(s.opts.urls)[0])).toEqual([
      'bass/rr1/Eb2.ogg',
      'bass/rr2/Eb2.ogg',
      'bass/rr3/Eb2.ogg',
      'bass/rr4/Eb2.ogg',
      'drums/rr1/ride.ogg',
      'drums/rr2/ride.ogg',
      'drums/rr3/ride.ogg',
      'drums/rr4/ride.ogg',
    ])
  })

  it('falls back to the synth bass alone when bass samples fail', async () => {
    Sampler.outcome = (urls) => ('Eb1' in urls ? 'error' : 'load')
    const engine = new AudioEngine(makeFetcher())
    const status = await engine.preload()
    expect(status.bass).toBe('synth')
    expect(status.drums).toBe('samples')
    expect(status.errors).toEqual(['Bass samples: decode failed'])
    await engine.play(baseOpts)
    const bass = Part.instances[2]
    bass.callback(1.5, bass.events[0])
    expect(MonoSynth.instances[0].triggerAttackRelease).toHaveBeenCalledWith('F2', '0:1:0', 1.5, 0.9)
  })

  it('falls back to synth drums alone when drum samples fail', async () => {
    Sampler.outcome = (urls) => ('C4' in urls ? 'error' : 'load')
    const engine = new AudioEngine(makeFetcher())
    const status = await engine.preload()
    expect(status).toEqual({
      bass: 'samples',
      drums: 'synth',
      format: 'mp3',
      errors: ['Drum samples: decode failed'],
    })
    await engine.play(baseOpts)
    const drums = Part.instances[1]
    drums.callback(1, drums.events[0])
    expect(MetalSynth.instances[0].triggerAttackRelease).toHaveBeenCalledWith(330, '8n', 1, 0.65)
  })

  it('waits for samples to load before scheduling playback', async () => {
    vi.useFakeTimers()
    Sampler.outcome = () => 'hang'
    const engine = new AudioEngine(makeFetcher())
    const playing = engine.play(baseOpts)
    await vi.advanceTimersByTimeAsync(1000)
    expect(Part.instances).toHaveLength(0)
    expect(transport.start).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(15_000) // load timeout -> synth fallback
    await playing
    vi.useRealTimers()
    expect(transport.start).toHaveBeenCalled()
    expect(MonoSynth.instances).toHaveLength(1)
  })

  it('applies volume and mute set before loading finishes', async () => {
    const engine = new AudioEngine(makeFetcher())
    engine.setVolume('bass', 0.5)
    engine.setMute('drums', true)
    await engine.preload()
    const [bassVol, drumVol] = Volume.instances
    expect(bassVol.volume.value).toBeCloseTo(20 * Math.log10(0.5))
    expect(drumVol.mute).toBe(true)
  })
})

describe('AudioEngine defaults', () => {
  it('starts at 120 BPM', () => {
    expect(new AudioEngine(makeFetcher()).getTempo()).toBe(120)
  })
})

describe('AudioEngine position updates', () => {
  type Ev = { bar: number; beat: number }

  it('reports each beat through Tone.Draw at the audio time', async () => {
    const onPosition = vi.fn()
    const engine = new AudioEngine(makeFetcher())
    await engine.play({ ...baseOpts, onPosition })
    onPosition.mockClear()
    const bass = Part.instances[2]
    bass.callback(2.5, bass.events[5])
    expect(draw.schedule).toHaveBeenCalledWith(expect.any(Function), 2.5)
    expect(onPosition).toHaveBeenCalledWith({ bar: 1, beat: 1 })
    const last = bass.events[95] as Ev
    bass.callback(3, last)
    expect(onPosition).toHaveBeenLastCalledWith({ bar: 11, beat: 3 })
  })

  it('reports form positions (not absolute bars) in later choruses', async () => {
    const onPosition = vi.fn()
    const engine = new AudioEngine(makeFetcher())
    await engine.play({ ...baseOpts, onPosition })
    const bass = Part.instances[2]
    bass.callback(0, bass.events[48]) // first beat of chorus 2
    expect(onPosition).toHaveBeenLastCalledWith({ bar: 0, beat: 0 })
  })

  it('clears the position on stop and at the natural end', async () => {
    const onPosition = vi.fn()
    const engine = new AudioEngine(makeFetcher())
    await engine.play({ ...baseOpts, onPosition })
    onPosition.mockClear()
    engine.stop()
    expect(onPosition).toHaveBeenCalledWith(null)
    expect(draw.cancel).toHaveBeenCalled()

    ToneMock.resetToneMock()
    await engine.play({ ...baseOpts, onPosition })
    onPosition.mockClear()
    transport.scheduleOnce.mock.calls[0][0](0) // end of last chorus
    expect(onPosition).toHaveBeenCalledWith(null)
  })

  it('ignores Draw callbacks that fire after stop', async () => {
    const onPosition = vi.fn()
    const engine = new AudioEngine(makeFetcher())
    await engine.play({ ...baseOpts, onPosition })
    const bass = Part.instances[2]
    let pending: (() => void) | undefined
    draw.schedule.mockImplementationOnce((cb: () => void) => {
      pending = cb
    })
    bass.callback(1, bass.events[0])
    engine.stop()
    onPosition.mockClear()
    pending!()
    expect(onPosition).not.toHaveBeenCalled()
  })
})
