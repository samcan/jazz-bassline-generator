import { describe, expect, it } from 'vitest'
import {
  change,
  chordAt,
  formOf,
  isPlayable,
  moveSpot,
  setChord,
  startHistory,
  undo,
  type ChordBeat,
  type Form,
} from './edit'

const form: Form = {
  bars: [
    [{ symbol: 'F7', beats: 4 }],
    [
      { symbol: 'Cm7', beats: 2 },
      { symbol: 'F7', beats: 2 },
    ],
    [{ symbol: null, beats: 4 }],
  ],
  sections: [{ label: 'A', start_bar: 0 }],
}
const at = (bar: number, beat: ChordBeat) => ({ bar, beat })

describe('chordAt', () => {
  it('finds the chord that starts on a beat', () => {
    expect(chordAt(form, at(0, 0))).toBe('F7')
    expect(chordAt(form, at(0, 2))).toBeNull()
    expect(chordAt(form, at(1, 2))).toBe('F7')
    expect(chordAt(form, at(2, 0))).toBeNull()
    expect(chordAt(form, at(9, 0))).toBeNull()
  })
})

describe('setChord', () => {
  it('replaces a chord and leaves the rest alone', () => {
    const edited = setChord(form, at(0, 0), 'Bb13')
    expect(edited.bars).toEqual([[{ symbol: 'Bb13', beats: 4 }], form.bars[1], form.bars[2]])
    expect(edited.sections).toBe(form.sections)
    expect(chordAt(form, at(0, 0))).toBe('F7') // the original isn't changed
  })

  it('splits a bar when a chord is written on beat 3', () => {
    expect(setChord(form, at(0, 2), 'D7').bars[0]).toEqual([
      { symbol: 'F7', beats: 2 },
      { symbol: 'D7', beats: 2 },
    ])
  })

  it('joins the bar again when beat 3 is cleared', () => {
    expect(setChord(form, at(1, 2), null).bars[1]).toEqual([{ symbol: 'Cm7', beats: 4 }])
  })

  it('leaves a blank on beat 1, where the last chord carries on', () => {
    expect(setChord(form, at(1, 0), null).bars[1]).toEqual([
      { symbol: null, beats: 2 },
      { symbol: 'F7', beats: 2 },
    ])
    expect(setChord(form, at(2, 2), 'C7').bars[2]).toEqual([
      { symbol: null, beats: 2 },
      { symbol: 'C7', beats: 2 },
    ])
    expect(setChord(form, at(0, 0), null).bars[0]).toEqual([{ symbol: null, beats: 4 }])
  })

  it('returns the same form when nothing changes', () => {
    expect(setChord(form, at(0, 0), 'F7')).toBe(form)
    expect(setChord(form, at(0, 2), null)).toBe(form)
  })
})

describe('moveSpot', () => {
  it('steps through beats 1 and 3 of every bar', () => {
    expect(moveSpot(form, at(0, 0), 1)).toEqual(at(0, 2))
    expect(moveSpot(form, at(0, 2), 1)).toEqual(at(1, 0))
    expect(moveSpot(form, at(1, 0), -1)).toEqual(at(0, 2))
    expect(moveSpot(form, at(0, 2), 4)).toEqual(at(2, 2))
  })

  it('stops at the ends', () => {
    expect(moveSpot(form, at(0, 0), -1)).toBeNull()
    expect(moveSpot(form, at(2, 2), 1)).toBeNull()
  })
})

describe('isPlayable', () => {
  it('needs a chord on beat 1 of the first bar', () => {
    expect(isPlayable(form)).toBe(true)
    expect(isPlayable(setChord(form, at(0, 0), null))).toBe(false)
    expect(isPlayable(setChord(setChord(form, at(0, 0), null), at(0, 2), 'F7'))).toBe(false)
  })
})

describe('formOf', () => {
  it("takes a chart's bars and sections", () => {
    expect(formOf({ preset_id: 'blues-f', key: 'F', ...form })).toEqual(form)
  })
})

describe('history', () => {
  it('undoes each edit in turn', () => {
    const one = setChord(form, at(0, 0), 'C7')
    const two = setChord(one, at(0, 2), null)
    const three = setChord(one, at(0, 2), 'G7')
    expect(two).toBe(one)
    let history = startHistory(form)
    for (const next of [one, two, three]) history = change(history, next)
    expect(history.past).toHaveLength(2) // the edit that changed nothing isn't counted
    history = undo(history)
    expect(history.form).toBe(one)
    history = undo(history)
    expect(history).toEqual(startHistory(form))
    expect(undo(history)).toBe(history)
  })
})
