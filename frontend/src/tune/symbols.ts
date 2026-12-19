// Reading the chord symbols typed into the chart.
import type { ChordType } from '../api'

/**
 * A typed chord symbol in the form the API reads, or null if it isn't a chord
 * the API knows. The root may be lower case ("bb7" is Bb7), and ♭ and ♯ and
 * spaces are accepted; the rest is kept as typed.
 */
export function readSymbol(text: string, types: ChordType[]): string | null {
  const plain = text.replace(/\s/g, '').replaceAll('♭', 'b').replaceAll('♯', '#')
  const m = /^([A-Ga-g][b#]?)(.*)$/.exec(plain)
  if (!m || !types.some((t) => t.suffixes.includes(m[2]))) return null
  return m[1][0].toUpperCase() + plain.slice(1)
}
