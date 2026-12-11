/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Checks on the page style in App.css, which jsdom doesn't apply.
const css = readFileSync('src/App.css', 'utf8') // tests run from frontend/

describe('wide layout', () => {
  const wide = css.slice(css.indexOf('@media (min-width: 60rem) {'))

  it('has a media query for wide screens', () => {
    expect(css).toContain('@media (min-width: 60rem) {')
  })

  it('makes the controls a two-column grid with the mixer on the right and Play across the bottom', () => {
    expect(wide).toMatch(
      /\.controls \{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);/,
    )
    expect(wide).toMatch(/\.controls > \.mixer \{[^}]*grid-column: 2;[^}]*grid-row: 1 \/ span 3;/)
    expect(wide).toMatch(/\.controls > \.transport \{[^}]*grid-column: 1 \/ -1;/)
  })
})

describe('mixer layout', () => {
  it('lines up the channels on one grid, so both mute buttons are the same width', () => {
    expect(css).toMatch(/\n\.mixer \{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\) auto;/)
    expect(css).toMatch(/\n\.channel \{[^}]*grid-column: 1 \/ -1;[^}]*grid-template-columns: subgrid;/)
  })
})
