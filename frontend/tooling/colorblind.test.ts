// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  DEFICIENCIES,
  DISTINCT_PAIRS,
  GRADIENT_PAIRS,
  MIN_DIFFERENCE,
  checkColorBlindness,
  contrast,
  deltaE2000,
  formatColorBlindness,
  pairsFromAxe,
  paletteFromCss,
  parseColor,
  resolvePairs,
  simulate,
  toHex,
  toLab,
} from './colorblind.ts'

describe('parseColor', () => {
  it('reads hex and rgb() colors', () => {
    expect(parseColor('#7a5719')).toEqual([122, 87, 25])
    expect(parseColor('#fff')).toEqual([255, 255, 255])
    expect(parseColor('rgb(10, 20, 30)')).toEqual([10, 20, 30])
    expect(parseColor('rgba(10 20 30 / 0.5)')).toEqual([10, 20, 30])
  })

  it('refuses anything else', () => {
    expect(() => parseColor('red')).toThrow(/Can't parse/)
  })
})

describe('contrast', () => {
  it('gives WCAG ratios', () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21)
    expect(contrast(parseColor('#777777'), [255, 255, 255])).toBeCloseTo(4.48, 2)
  })
})

describe('simulate', () => {
  it.each(DEFICIENCIES.map((d) => d.id))('leaves black, white and greys unchanged under %s', (d) => {
    for (const grey of [0, 128, 255]) {
      const out = simulate([grey, grey, grey], d)
      for (const v of out) expect(v).toBeCloseTo(grey, -0.5)
    }
  })

  it('turns red into a dark olive with protanopia (Machado 2009)', () => {
    const [r, g, b] = simulate([255, 0, 0], 'protanopia')
    expect(toHex([r, g, b])).toBe('#6d5f00')
    expect(b).toBeLessThan(1)
  })

  it('makes red and green hard to tell apart with deuteranopia', () => {
    const red = toLab(simulate(parseColor('#c0392b'), 'deuteranopia'))
    const green = toLab(simulate(parseColor('#27ae60'), 'deuteranopia'))
    expect(deltaE2000(red, green)).toBeLessThan(
      deltaE2000(toLab(parseColor('#c0392b')), toLab(parseColor('#27ae60'))) / 2,
    )
  })

  it('keeps only the luminance with achromatopsia', () => {
    const c = parseColor('#9e2a2b')
    const [r, g, b] = simulate(c, 'achromatopsia')
    expect(r).toBeCloseTo(g)
    expect(g).toBeCloseTo(b)
    expect(contrast(simulate(c, 'achromatopsia'), [255, 255, 255])).toBeCloseTo(contrast(c, [255, 255, 255]), 1)
  })
})

describe('deltaE2000', () => {
  // Test pairs from Sharma, Wu & Dalal (2005), "The CIEDE2000 color-difference formula".
  it.each([
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 0, 0], [50, -1, 2], 2.3669],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
    [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
  ] as [[number, number, number], [number, number, number], number][])(
    'matches Sharma test data: %j vs %j',
    (a, b, expected) => {
      expect(deltaE2000(a, b)).toBeCloseTo(expected, 3)
    },
  )

  it('is 0 for the same color', () => {
    expect(deltaE2000(toLab([120, 80, 30]), toLab([120, 80, 30]))).toBe(0)
  })
})

describe('palette pairs', () => {
  const css = `:root {\n  --a: #111111;\n  --b: #fafafa;\n  --x: rgb(1 2 3 / 0.5);\n}\n.other { --c: #222222; }`

  it('reads the hex variables on :root only', () => {
    expect(paletteFromCss(css)).toEqual({ '--a': '#111111', '--b': '#fafafa' })
  })

  it('needs every variable the pairs use', () => {
    expect(() => resolvePairs({ '--a': '#111111' })).toThrow(/is not a #rrggbb color on :root/)
  })

  it('resolves the gradient and look-alike pairs to colors', () => {
    const names = new Set<string>([
      ...GRADIENT_PAIRS.flatMap((p) => [p.fg, p.bg]),
      ...DISTINCT_PAIRS.flatMap((p) => [p.a, p.b]),
    ])
    const palette = Object.fromEntries([...names].map((n) => [n, '#808080']))
    const pairs = resolvePairs(palette)
    expect(pairs.contrast).toHaveLength(GRADIENT_PAIRS.length)
    expect(pairs.distinct).toHaveLength(DISTINCT_PAIRS.length)
    expect(pairs.contrast[0].fg).toBe('#808080')
  })
})

describe('pairsFromAxe', () => {
  const node = (target: string, fg: string, bg: string, ratio = '4.5:1') => ({
    target: [target],
    any: [{ data: { fgColor: fg, bgColor: bg, expectedContrastRatio: ratio } }],
  })

  it('takes each color-contrast element once, with the states it was seen in and its AA minimum', () => {
    const pairs = pairsFromAxe([
      { state: 'stopped', rules: [{ id: 'color-contrast', nodes: [node('h2', '#000000', '#ffffff', '3:1')] }] },
      {
        state: 'playing',
        rules: [
          { id: 'color-contrast', nodes: [node('h2', '#000000', '#ffffff', '3:1'), node('.x', '#111111', '#eeeeee')] },
          { id: 'label', nodes: [node('#y', '#000000', '#ffffff')] },
        ],
      },
    ])
    expect(pairs).toEqual([
      { label: '`h2`', fg: '#000000', bg: '#ffffff', min: 3, states: ['stopped', 'playing'] },
      { label: '`.x`', fg: '#111111', bg: '#eeeeee', min: 4.5, states: ['playing'] },
    ])
  })

  it('skips elements whose background axe could not work out', () => {
    expect(
      pairsFromAxe([
        {
          state: 's',
          rules: [{ id: 'color-contrast', nodes: [{ target: ['h1'], any: [{ data: { fgColor: '#000' } }] }] }],
        },
      ]),
    ).toEqual([])
  })
})

describe('checkColorBlindness and formatColorBlindness', () => {
  const elements = [{ label: '`.ok`', fg: '#000000', bg: '#ffffff', min: 4.5, states: ['stopped'] }]
  // Ivory on bronze: 4.55:1 with normal vision, 4.36:1 with deuteranopia.
  const gradients = [{ label: 'Ivory on bronze', fg: '#f4ecd8', bg: '#8a6420', min: 4.5 }]
  const distinct = [
    { label: 'Gold vs red', a: '#7a5719', b: '#9e2a2b', otherCues: 'labels' },
    { label: 'Black vs white', a: '#000000', b: '#ffffff', otherCues: 'none' },
  ]
  const results = checkColorBlindness(elements, gradients, distinct)
  const report = formatColorBlindness(results)

  it('checks every pair under every deficiency', () => {
    expect(results.map((r) => r.deficiency.id)).toEqual(['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'])
    for (const r of results) {
      expect(r.elements[0].simulated).toBeCloseTo(21)
      expect(r.distinct[1].difference).toBeGreaterThan(MIN_DIFFERENCE)
    }
  })

  it('reports look-alike pairs below the minimum difference, with their other cues', () => {
    const deut = results.find((r) => r.deficiency.id === 'deuteranopia')!
    expect(deut.distinct[0].difference).toBeLessThan(MIN_DIFFERENCE)
    expect(report).toMatch(/### Deuteranopia[\s\S]*\| Gold vs red \| \d+\.\d \*\*\(below 10\)\*\* \| labels \|/)
  })

  it('lists text that drops below AA, with the ratio before and after', () => {
    const failing = results.filter((r) => r.gradients[0].simulated < 4.5).map((r) => r.deficiency.name)
    expect(failing).toEqual(['Deuteranopia'])
    expect(report).toContain('Text below AA:')
    expect(report).toMatch(/- Ivory on bronze: 4\.55 → \*\*4\.36\*\* \(needs 4\.5\), `#f4ecd8` on `#8a6420`/)
  })

  it('summarises each deficiency in a table, and names the closest pass when nothing fails', () => {
    expect(report).toContain('| Type | Text below AA (page) | Text below AA (gradients) | Hard to tell apart |')
    expect(report).toMatch(/\| Protanopia \(no red cones\) \| 0 of 1 \|/)
    const passing = formatColorBlindness(checkColorBlindness(elements, [], []))
    expect(passing).toContain('All text meets AA. Closest: `.ok` _(stopped)_, 21.00 → 21.00 (needs 4.5).')
  })
})
