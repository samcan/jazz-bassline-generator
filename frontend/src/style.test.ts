/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Checks on the page style in App.css, which jsdom doesn't apply.
const css = readFileSync('src/App.css', 'utf8') // tests run from frontend/
const rootBlock = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')))
const colour = (name: string) => {
  const m = rootBlock.match(new RegExp(`\\s${name}:\\s*(#[0-9a-f]{6});`))
  if (!m) throw new Error(`${name} is not a #rrggbb color on :root`)
  return m[1]
}

// WCAG 2 relative luminance and contrast ratio of two #rrggbb colors.
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('contrast', () => {
  it('computes WCAG ratios', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
  })

  it.each([
    ['labels on the panel', '--accent', '--panel', 4.5],
    ['the Play icon on the light top of its gradient', '--on-accent', '--accent-light', 4.5],
    ['the Play icon on the middle of its gradient', '--on-accent', '--accent', 4.5],
    ['the Stop icon on the light top of its gradient', '--on-stop', '--stop-light', 4.5],
    ['the Stop and mute-on icons on red', '--on-stop', '--stop', 4.5],
    ['muted text on the page', '--muted', '--bg', 4.5],
    ['muted text on the panel', '--muted', '--panel', 4.5],
    ['button tooltips', '--bg', '--text', 4.5],
    ['body text on the panel', '--text', '--panel', 4.5],
    ['chord symbols and slashes on the current-beat highlight', '--text', '--beat-highlight', 4.5],
    ['the server message title and diamonds on their box', '--accent', '--bg', 4.5],
    ['form values on their background', '--text', '--bg', 4.5],
    ['control borders on the panel', '--edge', '--panel', 3],
    ['the lightest part of the title on the page glow', '--accent-light', '--bg-glow', 3],
  ] as const)('meets WCAG AA for %s', (_what, fg, bg, min) => {
    expect(contrast(colour(fg), colour(bg))).toBeGreaterThanOrEqual(min)
  })
})

describe('fonts', () => {
  it('imports the bundled fonts instead of loading them from another site', () => {
    const main = readFileSync('src/main.tsx', 'utf8')
    expect(main).toContain("import '@fontsource/fascinate-inline'")
    expect(main).toContain("import '@fontsource/poiret-one'")
    expect(readFileSync('index.html', 'utf8')).not.toMatch(/fonts\.googleapis/)
  })

  it('sets the title in Fascinate Inline', () => {
    expect(css).toMatch(/\nh1 \{[^}]*font-family: 'Fascinate Inline'/)
  })

  it('uses Poiret One for the Art Deco labels', () => {
    expect(rootBlock).toMatch(/--deco-font: 'Poiret One'/)
    expect(css).toMatch(/:is\(\.field, [^{]*\{[^}]*font-family: var\(--deco-font\);/)
  })

  it('keeps form values in the system font, without the hairline stroke', () => {
    expect(css).toMatch(/:is\(select, input, option\) \{[^}]*-webkit-text-stroke: 0;/)
  })
})

describe('notices window', () => {
  it('outlines the scrolling body when it has keyboard focus', () => {
    expect(css).toMatch(/\.notices-body:focus-visible \{[^}]*outline: 2px solid var\(--accent\);/)
  })
})

describe('panel', () => {
  it('draws the box around the controls and the chart on .panel, not on the controls', () => {
    expect(css).toMatch(/\n\.panel \{[^}]*padding: 1\.75rem;[^}]*background: var\(--panel\);/)
    expect(css).toMatch(/\n\.panel \{[^}]*border: 4px double var\(--accent-dark\);/)
    expect(css).not.toMatch(/\n\.controls \{[^}]*(border|background|box-shadow):/)
  })

  it('narrows the side padding on small phones, giving the controls and chart more room', () => {
    const phone = css.slice(css.indexOf('@media (width < 25rem) {'))
    expect(phone).toMatch(/^@media \(width < 25rem\) \{\s*\.panel \{\s*padding-inline: 1rem;/)
  })

  it('separates the chord chart from the controls with a gold rule', () => {
    expect(css).toMatch(/\.chart-panel \{[^}]*border-top: 1px solid var\(--accent-dark\);/)
  })
})

describe('wide layout', () => {
  const wide = css.slice(css.indexOf('@media (min-width: 60rem) {'))

  it('has a media query for wide screens', () => {
    expect(css).toContain('@media (min-width: 60rem) {')
  })

  it('makes the controls a two-column grid with the mixer on the right and Play centered below', () => {
    expect(wide).toMatch(
      /\.controls \{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);/,
    )
    expect(wide).toMatch(/\.controls > \.mixer \{[^}]*grid-column: 2;[^}]*grid-row: 1 \/ span 3;/)
    expect(wide).toMatch(/\.controls > \.transport \{[^}]*grid-column: 1 \/ -1;[^}]*justify-self: center;/)
  })

  it('keeps Play and Stop from filling the panel', () => {
    expect(css).toMatch(/\n\.transport \{[^}]*align-self: center;[^}]*width: 9rem;/)
  })
})

describe('server message', () => {
  it('covers the panel', () => {
    expect(css).toMatch(/\n\.panel \{[^}]*position: relative;/)
    expect(css).toMatch(/\n\.wake-cover \{[^}]*position: absolute;[^}]*inset: 0;/)
  })

  it('moves only when the visitor has not asked for reduced motion', () => {
    const motion = css.indexOf('@media (prefers-reduced-motion: no-preference) {')
    expect(motion).toBeGreaterThan(-1)
    expect(css.indexOf('animation: wake-pulse')).toBeGreaterThan(motion)
    expect(css.indexOf('animation: turn')).toBeGreaterThan(motion)
    expect(css.match(/animation: /g)).toHaveLength(2)
  })
})

describe('rows of fields', () => {
  it('wraps a field that does not fit onto the next line, like Key under Tune on a narrow phone', () => {
    expect(css).toMatch(/\n\.row \{[^}]*display: flex;[^}]*flex-wrap: wrap;/)
    expect(css).toMatch(/\n\.row > \* \{[^}]*flex: 1 1 auto;[^}]*min-width: 0;/)
  })

  it('lets a menu shrink to the line, so it never sticks out of the panel', () => {
    expect(css).toMatch(/\n\.row select \{[^}]*max-width: 100%;/)
  })
})

describe('mixer layout', () => {
  it('lines up the channels on one grid, so both mute buttons are the same width', () => {
    expect(css).toMatch(/\n\.mixer \{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\) auto;/)
    expect(css).toMatch(/\n\.channel \{[^}]*grid-column: 1 \/ -1;[^}]*grid-template-columns: subgrid;/)
  })
})
