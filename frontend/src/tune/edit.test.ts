import { describe, expect, it } from 'vitest'
import {
  BLANK_BARS,
  MAX_BARS,
  addBar,
  blankForm,
  change,
  chordAt,
  deleteBar,
  formOf,
  isPlayable,
  moveSpot,
  sectionAt,
  setChord,
  setSection,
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

/** A form with one chord per bar, and sections written as "A0 B4". */
const tune = (chords: string, sections = ''): Form => ({
  bars: chords.split(' ').map((symbol) => [{ symbol, beats: 4 }]),
  sections: (sections.match(/\S+/g) ?? []).map((s) => ({ label: s[0], start_bar: Number(s.slice(1)) })),
})
const chords = (f: Form) => f.bars.map(([first]) => first.symbol ?? '-').join(' ')
const sections = (f: Form) => f.sections.map((s) => s.label + s.start_bar).join(' ')

describe('addBar', () => {
  const ab = tune('C D E F', 'A0 B2')

  it('puts a blank bar before the bar at the index, moving later letters', () => {
    const added = addBar(ab, 1)
    expect(chords(added)).toBe('C - D E F')
    expect(sections(added)).toBe('A0 B3')
    expect(chords(ab)).toBe('C D E F') // the original isn't changed
  })

  it('adds to the section before when the index starts a section', () => {
    const added = addBar(ab, 2)
    expect(chords(added)).toBe('C D - E F')
    expect(sections(added)).toBe('A0 B3')
  })

  it('keeps the first letter on the first bar', () => {
    expect(sections(addBar(ab, 0))).toBe('A0 B3')
    expect(chords(addBar(ab, 0))).toBe('- C D E F')
  })

  it('adds at the end', () => {
    expect(chords(addBar(ab, 4))).toBe('C D E F -')
    expect(sections(addBar(ab, 4))).toBe('A0 B2')
  })

  it(`stops at ${MAX_BARS} bars`, () => {
    let long = ab
    for (let i = 0; i < 100; i++) long = addBar(long, 0)
    expect(long.bars).toHaveLength(MAX_BARS)
    expect(addBar(long, 0)).toBe(long)
  })
})

describe('deleteBar', () => {
  it('removes the bar and moves later letters back', () => {
    const left = deleteBar(tune('C D E F', 'A0 B2'), 1)
    expect(chords(left)).toBe('C E F')
    expect(sections(left)).toBe('A0 B1')
  })

  it("moves a letter to its section's next bar", () => {
    const left = deleteBar(tune('C D E F', 'A0 B2'), 2)
    expect(chords(left)).toBe('C D F')
    expect(sections(left)).toBe('A0 B2')
    expect(sections(deleteBar(tune('C D E F', 'A0 B2'), 0))).toBe('A0 B1')
  })

  it('drops the letter with the last bar of its section', () => {
    expect(sections(deleteBar(tune('C D E F', 'A0 B2 C3'), 2))).toBe('A0 C2')
    expect(sections(deleteBar(tune('C D E F', 'A0 B3'), 3))).toBe('A0')
    expect(sections(deleteBar(tune('C D', 'A0 B1'), 0))).toBe('B0')
  })

  it('keeps the only bar, and ignores bars that are not there', () => {
    const one = tune('C', 'A0')
    expect(deleteBar(one, 0)).toBe(one)
    const two = tune('C D')
    expect(deleteBar(two, 2)).toBe(two)
  })

  it('undoes adding a bar', () => {
    const ab = tune('C D E F', 'A0 B2')
    for (let i = 1; i <= 4; i++) expect(deleteBar(addBar(ab, i), i)).toEqual(ab)
  })
})

describe('sections', () => {
  const ab = tune('C D E F', 'A0 B2')

  it('finds the letter that starts on a bar', () => {
    expect([0, 1, 2].map((b) => sectionAt(ab, b))).toEqual(['A', '', 'B'])
  })

  it('adds, renames and removes letters, in order', () => {
    expect(sections(setSection(ab, 1, 'x'))).toBe('A0 X1 B2')
    expect(sections(setSection(ab, 0, 'C'))).toBe('C0 B2')
    expect(sections(setSection(ab, 2, ' '))).toBe('A0')
  })

  it('cuts long names short and ignores a name that stays the same', () => {
    expect(sectionAt(setSection(ab, 3, 'intro'), 3)).toBe('INT')
    expect(setSection(ab, 0, 'a')).toBe(ab)
    expect(setSection(ab, 1, '')).toBe(ab)
  })

  it('replaces the unlabeled section the Blues starts with', () => {
    const blues: Form = { ...tune('C D'), sections: [{ label: '', start_bar: 0 }] }
    expect(setSection(blues, 0, '')).toBe(blues)
    expect(setSection(blues, 0, 'A').sections).toEqual([{ label: 'A', start_bar: 0 }])
  })
})

describe('blankForm', () => {
  it('has only blank bars, so it needs a chord before it can play', () => {
    const blank = blankForm()
    expect(blank.bars).toHaveLength(BLANK_BARS)
    expect(chords(blank)).toBe(Array(BLANK_BARS).fill('-').join(' '))
    expect(isPlayable(blank)).toBe(false)
    expect(isPlayable(setChord(blank, at(0, 0), 'C'))).toBe(true)
  })
})
