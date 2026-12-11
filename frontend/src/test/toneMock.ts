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
}

export const getTransport = () => transport
export const start = vi.fn(async () => {})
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
export class MetalSynth extends Synth {}
export class NoiseSynth extends Synth {}
export class MembraneSynth extends Synth {}
export class Filter extends Node {
  constructor(..._args: unknown[]) {
    super()
  }
}

export class Part<T = unknown> {
  static instances: Part[] = []
  loop = false
  loopEnd: string | number = 0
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
  Part.instances = []
  transport.bpm.value = 120
  transport.swing = 0
  transport.position = 0
  transport.start.mockClear()
  transport.stop.mockClear()
  transport.cancel.mockClear()
  transport.scheduleOnce.mockClear()
  start.mockClear()
}
