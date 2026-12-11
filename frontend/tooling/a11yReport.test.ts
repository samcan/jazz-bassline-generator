// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type AxeRule, type StateResult, formatReport, groupFindings, nodeMessage, nodeTarget } from './a11yReport.ts'

const contrast = (target: string, ratio: string): AxeRule => ({
  id: 'color-contrast',
  impact: 'serious',
  help: 'Elements must meet minimum color contrast ratio thresholds',
  helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
  nodes: [{ target: [target], any: [{ message: `Element has insufficient color contrast of ${ratio}` }] }],
})
const gradient: AxeRule = {
  id: 'color-contrast',
  impact: null,
  help: 'Elements must meet minimum color contrast ratio thresholds',
  helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
  nodes: [{ target: ['.transport'], any: [{ message: 'background gradient' }] }],
}
const label: AxeRule = {
  id: 'label',
  impact: 'critical',
  help: 'Form elements must have labels',
  helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/label',
  nodes: [{ target: ['#x'], all: [{ message: 'no label' }], none: [{ message: 'no title' }] }],
}

const results: StateResult[] = [
  { state: 'stopped', violations: [contrast('.field', '3.65')], incomplete: [gradient] },
  {
    state: 'playing',
    violations: [contrast('.field', '3.65'), contrast('.mute.on', '3.1'), label],
    incomplete: [gradient],
  },
]
const info = { url: 'http://localhost:4173/', axeVersion: '4.10.0', browser: 'Chromium 140', viewport: '1280×900' }

describe('nodeMessage', () => {
  it('joins the any, all and none messages without repeats', () => {
    expect(nodeMessage(label.nodes[0])).toBe('no label; no title')
    expect(nodeMessage({ target: ['a'], any: [{ message: 'x' }, { message: 'x' }] })).toBe('x')
  })

  it('has a fallback when axe gives no message', () => {
    expect(nodeMessage({ target: ['a'] })).toBe('No details')
  })
})

describe('nodeTarget', () => {
  it('joins the selectors of nested frames', () => {
    expect(nodeTarget({ target: ['iframe', ['#a', '.b']] })).toBe('iframe >> #a .b')
  })
})

describe('groupFindings', () => {
  it('reports each rule and element once, with the states it was seen in', () => {
    const findings = groupFindings(results, 'violations')
    const contrastFinding = findings.find((f) => f.rule.id === 'color-contrast')!
    expect(contrastFinding.elements.get('.field')?.states).toEqual(['stopped', 'playing'])
    expect(contrastFinding.elements.get('.mute.on')?.states).toEqual(['playing'])
  })

  it('puts the most serious rules first', () => {
    expect(groupFindings(results, 'violations').map((f) => f.rule.id)).toEqual(['label', 'color-contrast'])
  })
})

describe('formatReport', () => {
  const report = formatReport(results, info)

  it('says what ran and that it never fails', () => {
    expect(report).toContain('axe-core 4.10.0 in Chromium 140, 1280×900, on http://localhost:4173/.')
    expect(report).toContain('the check never fails')
  })

  it('counts the elements found in each state', () => {
    expect(report).toContain('| stopped | 1 | 1 |')
    expect(report).toContain('| playing | 3 | 1 |')
  })

  it('lists each violation with its element and, if not in every state, where it was seen', () => {
    expect(report).toContain(
      '### `color-contrast` (serious): Elements must meet minimum color contrast ratio thresholds',
    )
    expect(report).toContain('- `.field`: Element has insufficient color contrast of 3.65')
    expect(report).toContain('- `.mute.on` _(playing)_: Element has insufficient color contrast of 3.1')
  })

  it('lists what needs review, and what the check does not cover', () => {
    expect(report).toMatch(
      /## Needs review\n\n### `color-contrast`: [^\n]+\n\n[^\n]+\n\n- `\.transport`: background gradient/,
    )
    expect(report).toContain('## Not checked')
  })

  it('says None when there is nothing to report', () => {
    expect(formatReport([{ state: 'stopped', violations: [], incomplete: [] }], info)).toMatch(
      /## Violations\n\nNone\./,
    )
  })
})

describe('npm run a11y', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

  it('builds the app, then runs the check', () => {
    expect(pkg.scripts.a11y).toBe('npm run build && node tooling/a11y.ts')
  })

  it('uses dev dependencies only', () => {
    expect(pkg.devDependencies).toHaveProperty('playwright')
    expect(pkg.devDependencies).toHaveProperty('@axe-core/playwright')
    expect(pkg.dependencies).not.toHaveProperty('playwright')
  })

  it('is not part of CI', () => {
    const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8')
    expect(ci).not.toMatch(/a11y|playwright/)
  })
})
