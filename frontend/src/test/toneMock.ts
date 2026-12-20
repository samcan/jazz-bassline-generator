// Minimal stand-in for the parts of Tone.js the engine uses.
import { vi } from 'vitest'

export const transport = {
  bpm: { value: 120 },
  swing: 0,
  swingSubdivision: '8n',
  position: 0 as number | string,
  start: vi.fn(),
  stop: vi.fn(),
  cancel: vi.fn(),
  scheduleOnce: vi.fn<(cb: (time: number) => void, time: string) => number>(() => 0),
  scheduleRepeat: vi.fn<(cb: (time: number) => void, interval: string, start: string) => number>(() => 0),
}

export const draw = {
  // Run Draw callbacks immediately so tests can observe them.
  schedule: vi.fn((cb: () => void, _time: number) => cb()),
  cancel: vi.fn(),
}

export const getTransport = () => transport
export const getDraw = () => draw
export const start = vi.fn(async () => {})
/** Tone.Time for "bars:beats:sixteenths" strings or seconds, at the mock transport's tempo (4/4). */
export const Time = (value: string | number) => ({
  toSeconds: () => {
    if (typeof value === 'number') return value
    const [bars, beats, sixteenths] = value.split(':').map(Number)
    return ((bars * 4 + beats + sixteenths / 4) * 60) / transport.bpm.value
  },
})
export const gainToDb = (g: number) => 20 * Math.log10(g)

class Node {
  volume = { value: 0 }
  dispose = vi.fn()
  connect() {
    return this
  }
  toDestination() {
    return this
  }
}

export class Volume extends Node {
  static instances: Volume[] = []
  mute = false
  constructor() {
    super()
    Volume.instances.push(this)
  }
}

class Synth extends Node {
  triggerAttackRelease = vi.fn()
  frequency = { value: 0 }
  constructor(_opts?: unknown) {
    super()
  }
}

export class MonoSynth extends Synth {
  static instances: MonoSynth[] = []
  constructor(opts?: unknown) {
    super(opts)
    MonoSynth.instances.push(this)
  }
}
export class MetalSynth extends Synth {
  static instances: MetalSynth[] = []
  constructor(opts?: unknown) {
    super(opts)
    MetalSynth.instances.push(this)
  }
}
export class NoiseSynth extends Synth {
  static instances: NoiseSynth[] = []
  constructor(opts?: unknown) {
    super(opts)
    NoiseSynth.instances.push(this)
  }
}
export class MembraneSynth extends Synth {
  static instances: MembraneSynth[] = []
  constructor(opts?: unknown) {
    super(opts)
    MembraneSynth.instances.push(this)
  }
}

export type SamplerOutcome = 'load' | 'error' | 'hang'

interface SamplerOpts {
  urls: Record<string, string>
  baseUrl?: string
  release?: number
  onload?: () => void
  onerror?: (e: Error) => void
}

/** Sampler whose loading outcome tests choose via `Sampler.outcome(urls)`. */
export class Sampler extends Node {
  static instances: Sampler[] = []
  static outcome: (urls: Record<string, string>) => SamplerOutcome = () => 'load'
  readonly opts: SamplerOpts
  triggerAttack = vi.fn()
  triggerRelease = vi.fn()
  triggerAttackRelease = vi.fn()
  connected: unknown[] = []
  constructor(opts: SamplerOpts) {
    super()
    this.opts = opts
    Sampler.instances.push(this)
    const outcome = Sampler.outcome(opts.urls)
    // Real samplers report asynchronously once their buffers decode.
    if (outcome === 'load') queueMicrotask(() => opts.onload?.())
    else if (outcome === 'error') queueMicrotask(() => opts.onerror?.(new Error('decode failed')))
  }
  connect(target?: unknown) {
    this.connected.push(target)
    return this
  }
}
export class Reverb extends Node {
  static instances: Reverb[] = []
  readonly opts: unknown
  connected: unknown[] = []
  constructor(opts?: unknown) {
    super()
    this.opts = opts
    Reverb.instances.push(this)
  }
  connect(target?: unknown) {
    this.connected.push(target)
    return this
  }
}

export class Filter extends Node {
  constructor(..._args: unknown[]) {
    super()
  }
}

export class Part<T = unknown> {
  static instances: Part[] = []
  start = vi.fn()
  stop = vi.fn()
  dispose = vi.fn()
  readonly callback: (time: number, ev: T) => void
  readonly events: T[]
  constructor(callback: (time: number, ev: T) => void, events: T[]) {
    this.callback = callback
    this.events = events
    Part.instances.push(this as Part)
  }
}

export function resetToneMock() {
  Volume.instances = []
  MonoSynth.instances = []
  MetalSynth.instances = []
  NoiseSynth.instances = []
  MembraneSynth.instances = []
  Sampler.instances = []
  Reverb.instances = []
  Sampler.outcome = () => 'load'
  Part.instances = []
  transport.bpm.value = 120
  transport.swing = 0
  transport.position = 0
  transport.start.mockClear()
  transport.stop.mockClear()
  transport.cancel.mockClear()
  transport.scheduleOnce.mockClear()
  transport.scheduleRepeat.mockClear()
  start.mockClear()
  draw.schedule.mockClear()
  draw.cancel.mockClear()
}
