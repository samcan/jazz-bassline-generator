import { describe, expect, it } from 'vitest'
import type { NoteEvent } from '../api'
import {
  COUNT_IN_BARS,
  KEYS,
  chorusStartBar,
  countInPattern,
  drumPattern,
  endTime,
  loopBatch,
  midiToNoteName,
  prefetchTime,
  scheduleNotes,
  transportTime,
} from './schedule'

const note = (chorus: number, bar: number, beat: number, midi = 41): NoteEvent => ({
  chorus,
  bar,
  beat,
  midi,
  duration_beats: 1,
})

describe('midiToNoteName', () => {
  it.each([
    [28, 'E1'],
    [41, 'F2'],
    [46, 'A#2'],
    [55, 'G3'],
    [60, 'C4'],
    [69, 'A4'],
    [24, 'C1'],
  ])('%i -> %s', (midi, name) => {
    expect(midiToNoteName(midi)).toBe(name)
  })
})

describe('transportTime', () => {
  it('formats bars:beats:sixteenths', () => {
    expect(transportTime(3, 2)).toBe('3:2:0')
    expect(transportTime(0, 1, 2)).toBe('0:1:2')
  })
})

describe('chorusStartBar', () => {
  it('accounts for the count-in', () => {
    expect(COUNT_IN_BARS).toBe(1)
    expect(chorusStartBar(0, 12)).toBe(1)
    expect(chorusStartBar(1, 12)).toBe(13)
    expect(chorusStartBar(2, 32)).toBe(65)
    expect(chorusStartBar(1, 12, 0)).toBe(12)
  })
})

describe('scheduleNotes', () => {
  it('places notes after the count-in', () => {
    const out = scheduleNotes([note(0, 0, 0), note(0, 0, 3), note(0, 11, 2)], 12)
    expect(out.map((n) => n.time)).toEqual(['1:0:0', '1:3:0', '12:2:0'])
  })

  it('offsets later choruses by the form length', () => {
    const out = scheduleNotes([note(1, 0, 0), note(1, 5, 1)], 12)
    expect(out.map((n) => n.time)).toEqual(['13:0:0', '18:1:0'])
  })

  it('applies a chorus offset for loop mode', () => {
    const out = scheduleNotes([note(0, 0, 0)], 32, 3)
    expect(out[0].time).toBe('97:0:0')
  })

  it('converts pitch, duration and accents', () => {
    const [a, b] = scheduleNotes([note(0, 0, 0, 41), note(0, 0, 1, 46)], 12)
    expect(a.note).toBe('F2')
    expect(b.note).toBe('A#2')
    expect(a.duration).toBe('0:1:0')
    expect(a.velocity).toBeGreaterThan(b.velocity)
  })

  it('carries the form position for the chart highlight', () => {
    const out = scheduleNotes([note(1, 5, 2), note(0, 11, 3)], 12, 4)
    expect(out.map((n) => [n.bar, n.beat])).toEqual([
      [5, 2],
      [11, 3],
    ])
  })

  it('keeps one scheduled note per event', () => {
    const events = Array.from({ length: 48 }, (_, i) => note(0, Math.floor(i / 4), i % 4))
    expect(scheduleNotes(events, 12)).toHaveLength(48)
  })
})

describe('drumPattern', () => {
  const hits = drumPattern()
  const of = (drum: string) => hits.filter((h) => h.drum === drum).map((h) => h.time)

  it('rides on every beat plus swung skip notes on 2 and 4', () => {
    expect(of('ride')).toEqual(['0:0:0', '0:1:0', '0:1:2', '0:2:0', '0:3:0', '0:3:2'])
  })

  it('marks only the off-beat ride notes as skip notes', () => {
    const skips = hits.filter((h) => h.skip).map((h) => `${h.drum}@${h.time}`)
    expect(skips).toEqual(['ride@0:1:2', 'ride@0:3:2'])
  })

  it('has hi-hat on 2 and 4', () => {
    expect(of('hat')).toEqual(['0:1:0', '0:3:0'])
  })

  it('plays the kick evenly on every beat', () => {
    const kicks = hits.filter((h) => h.drum === 'kick')
    expect(kicks.map((k) => k.time)).toEqual(['0:0:0', '0:1:0', '0:2:0', '0:3:0'])
    // The recording is already a soft hit, so this is still a feathered kick.
    expect(kicks.map((k) => k.velocity)).toEqual([0.7, 0.7, 0.7, 0.7])
  })

  it('stays inside one bar with valid velocities', () => {
    expect(hits.every((h) => h.time.startsWith('0:'))).toBe(true)
    expect(hits.every((h) => h.velocity > 0 && h.velocity <= 1)).toBe(true)
  })
})

describe('countInPattern', () => {
  it('clicks the hi-hat on every beat of the count-in', () => {
    const hits = countInPattern()
    expect(hits.map((h) => h.time)).toEqual(['0:0:0', '0:1:0', '0:2:0', '0:3:0'])
    expect(hits.every((h) => h.drum === 'hat')).toBe(true)
    expect(countInPattern(2)).toHaveLength(8)
  })
})

describe('prefetchTime and endTime', () => {
  it('prefetches halfway through each chorus', () => {
    expect(prefetchTime(0, 12)).toBe('7:0:0')
    expect(prefetchTime(1, 12)).toBe('19:0:0')
    expect(prefetchTime(0, 32)).toBe('17:0:0')
  })

  it('fetches at least 8 bars at a time in loop mode', () => {
    expect([1, 2, 3, 7, 8, 12, 64].map(loopBatch)).toEqual([8, 4, 3, 2, 1, 1, 1])
  })

  it('ends after the last chorus', () => {
    expect(endTime(1, 12)).toBe('13:0:0')
    expect(endTime(3, 32)).toBe('97:0:0')
  })
})

describe('KEYS', () => {
  it('has all 12 keys', () => {
    expect(KEYS).toHaveLength(12)
    expect(new Set(KEYS).size).toBe(12)
  })
})
