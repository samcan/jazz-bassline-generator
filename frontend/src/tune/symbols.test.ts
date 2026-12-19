import { describe, expect, it } from 'vitest'
import type { ChordType } from '../api'
import { readSymbol } from './symbols'

const types: ChordType[] = [
  { quality: 'maj', suffixes: ['', 'maj'], notes: [0, 4, 7] },
  { quality: 'm', suffixes: ['m', '-'], notes: [0, 3, 7] },
  { quality: '7', suffixes: ['7'], notes: [0, 4, 7, 10] },
  { quality: 'm7', suffixes: ['m7'], notes: [0, 3, 7, 10] },
  { quality: 'm7b5', suffixes: ['m7b5'], notes: [0, 3, 6, 10] },
  { quality: 'm(maj7)', suffixes: ['m(maj7)'], notes: [0, 3, 7, 11] },
]

describe('readSymbol', () => {
  it.each([
    ['F7', 'F7'],
    ['Bb', 'Bb'],
    ['bb7', 'Bb7'],
    ['b7', 'B7'],
    ['bm', 'Bm'],
    ['f#m7', 'F#m7'],
    ['E♭m7♭5', 'Ebm7b5'],
    ['F♯7', 'F#7'],
    ['  C m7 ', 'Cm7'],
    ['Cm(maj7)', 'Cm(maj7)'],
    ['C-', 'C-'], // kept as typed
  ])('reads %s as %s', (typed, symbol) => {
    expect(readSymbol(typed, types)).toBe(symbol)
  })

  it.each(['', ' ', 'H7', '7', 'Cfoo', 'CM7', 'C/E', 'Bbb7', 'C7 F7'])('refuses "%s"', (typed) => {
    expect(readSymbol(typed, types)).toBeNull()
  })
})
