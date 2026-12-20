import { describe, expect, it } from 'vitest'
import type { NoteEvent } from '../api'
import {
  CHORUS_FILLS,
  COUNT_IN_BARS,
  ENDINGS,
  GROOVE,
  KEYS,
  chorusStartBar,
  countInPattern,
  endTime,
  loopBatch,
  midiToNoteName,
  prefetchTime,
  scheduleDrums,
  scheduleNotes,
  transportTime,
  type DrumBar,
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

describe('GROOVE', () => {
  const hits = GROOVE.flatMap((beat, i) => beat.map((h) => ({ ...h, at: i + h.offset })))
  const of = (drum: string) => hits.filter((h) => h.drum === drum).map((h) => h.at)

  it('rides on every beat plus swung skip notes on 2 and 4', () => {
    expect(of('ride')).toEqual([0, 1, 1.7, 2, 3, 3.7])
    expect(hits.filter((h) => h.drum === 'ride').map((h) => h.velocity)).toEqual([0.65, 0.75, 0.5, 0.65, 0.75, 0.5])
  })

  it('marks only the off-beat ride notes as skip notes', () => {
    expect(hits.filter((h) => h.skip).map((h) => [h.drum, h.at])).toEqual([
      ['ride', 1.7],
      ['ride', 3.7],
    ])
  })

  it('has hi-hat on 2 and 4', () => {
    expect(of('hat')).toEqual([1, 3])
  })

  it('plays the kick evenly on every beat', () => {
    expect(of('kick')).toEqual([0, 1, 2, 3])
    // The recording is already a soft hit, so this is still a feathered kick.
    expect(hits.filter((h) => h.drum === 'kick').map((k) => k.velocity)).toEqual([0.7, 0.7, 0.7, 0.7])
  })
})

describe('flourishes', () => {
  const drumsOf = (beat: DrumBar[number]) => beat.map((h) => h.drum)

  it('has the six fills and three endings the owner chose', () => {
    expect(CHORUS_FILLS).toHaveLength(6)
    expect(ENDINGS).toHaveLength(3)
    const all = [...CHORUS_FILLS, ...ENDINGS].map((bar) => JSON.stringify(bar))
    expect(new Set(all).size).toBe(9)
  })

  it.each([...CHORUS_FILLS, ...ENDINGS].map((bar, i) => [i, bar] as const))(
    'bar %i has four beats, with every hit inside its beat and at a valid velocity',
    (_, bar) => {
      expect(bar).toHaveLength(4)
      for (const h of bar.flat()) {
        expect(h.offset).toBeGreaterThanOrEqual(0)
        expect(h.offset).toBeLessThan(1)
        expect(h.velocity).toBeGreaterThan(0)
        expect(h.velocity).toBeLessThanOrEqual(1)
      }
      // No drum is struck twice at once.
      for (const beat of bar) expect(new Set(beat.map((h) => `${h.drum}@${h.offset}`)).size).toBe(beat.length)
    },
  )

  it('keeps the feet going through the fills, with no crash', () => {
    for (const fill of CHORUS_FILLS) {
      fill.forEach((beat, i) => {
        expect(drumsOf(beat)).toContain('kick')
        expect(drumsOf(beat).includes('hat')).toBe(i % 2 === 1)
        expect(drumsOf(beat)).not.toContain('crash')
      })
    }
  })

  it('ends with the crash and accented kick alone, on beat 4', () => {
    for (const ending of ENDINGS) {
      expect(ending[3]).toEqual([
        { offset: 0, drum: 'crash', velocity: 0.9 },
        { offset: 0, drum: 'kickAccent', velocity: 0.9 },
      ])
      expect(ending.slice(0, 3).flatMap(drumsOf)).not.toContain('crash')
    }
  })
})

describe('scheduleDrums', () => {
  const groove = (bar: number) => scheduleDrums(GROOVE, 1, 0, bar)

  it('plays the groove, then the last bar, after the count-in', () => {
    const hits = scheduleDrums(ENDINGS[0], 12, 0)
    expect(hits.slice(0, groove(1).length)).toEqual(groove(1))
    expect(hits.filter((h) => h.time.startsWith('11:'))).toEqual(groove(11))
    const last = hits.filter((h) => h.time.startsWith('12:'))
    expect(last).toHaveLength(ENDINGS[0].flat().length)
    expect(last.slice(-2)).toEqual([
      { time: '12:3:0', drum: 'crash', velocity: 0.9 },
      { time: '12:3:0', drum: 'kickAccent', velocity: 0.9 },
    ])
  })

  it('offsets later choruses by the form length', () => {
    expect(scheduleDrums(GROOVE, 12, 2)[0].time).toBe('25:0:0')
  })

  it('places swung and triplet notes exactly', () => {
    const at = (bar: DrumBar) =>
      scheduleDrums(bar, 1, 0).map((h) => {
        const [b, beat, sixteenth] = h.time.split(':').map(Number)
        return (b - 1) * 4 + beat + sixteenth / 4
      })
    expect(at(GROOVE)).toContain(1.7)
    const beat1 = at(CHORUS_FILLS[0]).slice(0, 3)
    ;[0, 1 / 3, 2 / 3].forEach((t, i) => expect(beat1[i]).toBeCloseTo(t))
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
