// Turns axe-core results from several page states into a Markdown report.
// Kept free of Playwright so it can be unit-tested.

/** The parts of an axe-core check result the report uses. */
export interface AxeCheck {
  message: string
}

/** The parts of an axe-core node result the report uses. */
export interface AxeNode {
  target: unknown[]
  any?: AxeCheck[]
  all?: AxeCheck[]
  none?: AxeCheck[]
}

/** The parts of an axe-core rule result the report uses. */
export interface AxeRule {
  id: string
  impact?: string | null
  help: string
  helpUrl: string
  nodes: AxeNode[]
}

/** axe-core's findings for one state of the page, e.g. "stopped". */
export interface StateResult {
  state: string
  violations: AxeRule[]
  incomplete: AxeRule[]
}

export interface ReportInfo {
  url: string
  axeVersion: string
  browser: string
  viewport: string
}

const IMPACT_ORDER = ['critical', 'serious', 'moderate', 'minor']

/** What axe says about one element: its check messages, or a fallback. */
export function nodeMessage(node: AxeNode): string {
  const messages = [...(node.any ?? []), ...(node.all ?? []), ...(node.none ?? [])].map((c) => c.message)
  return [...new Set(messages)].join('; ') || 'No details'
}

/** A CSS selector for the element, from axe's target (nested frames are joined with " >> "). */
export function nodeTarget(node: AxeNode): string {
  return node.target.map((t) => (Array.isArray(t) ? t.join(' ') : String(t))).join(' >> ')
}

interface Finding {
  rule: AxeRule
  elements: Map<string, { message: string; states: string[] }>
}

/** Merges the same rule and element across states, so each is reported once with the states it was seen in. */
export function groupFindings(results: StateResult[], kind: 'violations' | 'incomplete'): Finding[] {
  const byRule = new Map<string, Finding>()
  for (const result of results) {
    for (const rule of result[kind]) {
      const finding = byRule.get(rule.id) ?? { rule, elements: new Map() }
      byRule.set(rule.id, finding)
      for (const node of rule.nodes) {
        const key = nodeTarget(node)
        const element = finding.elements.get(key) ?? { message: nodeMessage(node), states: [] }
        if (!element.states.includes(result.state)) element.states.push(result.state)
        finding.elements.set(key, element)
      }
    }
  }
  const rank = (impact?: string | null) => {
    const i = IMPACT_ORDER.indexOf(impact ?? '')
    return i === -1 ? IMPACT_ORDER.length : i
  }
  return [...byRule.values()].sort(
    (a, b) => rank(a.rule.impact) - rank(b.rule.impact) || a.rule.id.localeCompare(b.rule.id),
  )
}

function section(title: string, findings: Finding[], allStates: number): string[] {
  const lines = [`## ${title}`, '']
  if (findings.length === 0) return [...lines, 'None.', '']
  for (const { rule, elements } of findings) {
    lines.push(`### \`${rule.id}\`${rule.impact ? ` (${rule.impact})` : ''}: ${rule.help}`, '', rule.helpUrl, '')
    for (const [target, { message, states }] of elements) {
      const where = states.length === allStates ? '' : ` _(${states.join(', ')})_`
      lines.push(`- \`${target}\`${where}: ${message}`)
    }
    lines.push('')
  }
  return lines
}

/** The full Markdown report. `extra` is an optional section, such as the color-blindness check, placed before Not checked. */
export function formatReport(results: StateResult[], info: ReportInfo, extra?: string): string {
  const count = (rules: AxeRule[]) => rules.reduce((n, r) => n + r.nodes.length, 0)
  const lines = [
    '# Accessibility check',
    '',
    `axe-core ${info.axeVersion} in ${info.browser}, ${info.viewport}, on ${info.url}.`,
    'This report is for information: the check never fails.',
    '',
    '| Page state | Violations | Needs review |',
    '|---|---|---|',
    ...results.map((r) => `| ${r.state} | ${count(r.violations)} | ${count(r.incomplete)} |`),
    '',
    ...section('Violations', groupFindings(results, 'violations'), results.length),
    ...section('Needs review', groupFindings(results, 'incomplete'), results.length),
    ...(extra ? [extra.trimEnd(), ''] : []),
    '## Not checked',
    '',
    "- Text over a gradient: axe can't work out the background, so it lists it under Needs review. `src/style.test.ts` and the color-blindness section check those color pairs from the palette.",
    '- How readable a font is, beyond its contrast.',
    '- Screen readers, and other browsers than Chromium.',
    '',
  ]
  return lines.join('\n')
}
