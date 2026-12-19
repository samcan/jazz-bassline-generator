// Color-blindness check for the accessibility report: simulates how colors look
// with each common type of color blindness and checks that text keeps enough
// contrast, and that things told apart by color still look different.
// Pure functions, so they can be unit-tested.

export type Rgb = [number, number, number] // 0-255 per channel

export type Deficiency = 'protanopia' | 'deuteranopia' | 'tritanopia' | 'achromatopsia'

export const DEFICIENCIES: { id: Deficiency; name: string; description: string }[] = [
  { id: 'protanopia', name: 'Protanopia', description: 'no red cones' },
  { id: 'deuteranopia', name: 'Deuteranopia', description: 'no green cones' },
  { id: 'tritanopia', name: 'Tritanopia', description: 'no blue cones' },
  { id: 'achromatopsia', name: 'Achromatopsia', description: 'no color vision' },
]

/** Machado, Oliveira & Fernandes (2009) matrices at full severity, applied to linear RGB. */
const MACHADO: Record<Exclude<Deficiency, 'achromatopsia'>, number[][]> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
}

/** Parses `#rgb`, `#rrggbb` or `rgb()`/`rgba()` (alpha ignored). */
export function parseColor(css: string): Rgb {
  const s = css.trim().toLowerCase()
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1]
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb
  }
  const rgb = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/)
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  throw new Error(`Can't parse color "${css}"`)
}

export const toHex = (c: Rgb) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

const toLinear = (v: number) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
const fromLinear = (c: number) => {
  const v = Math.min(1, Math.max(0, c))
  return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
}

/** WCAG 2 relative luminance. */
export function luminance(c: Rgb): number {
  const [r, g, b] = c.map(toLinear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG 2 contrast ratio, 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** How `c` looks with deficiency `d`. Achromatopsia keeps only the luminance. */
export function simulate(c: Rgb, d: Deficiency): Rgb {
  const lin = c.map(toLinear)
  if (d === 'achromatopsia') {
    const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
    const v = fromLinear(y)
    return [v, v, v]
  }
  return MACHADO[d].map((row) => fromLinear(row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2])) as Rgb
}

/** sRGB to CIE L*a*b* (D65). */
export function toLab(c: Rgb): [number, number, number] {
  const [r, g, b] = c.map(toLinear)
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}

/** CIEDE2000 color difference between two L*a*b* colors. About 2 is just noticeable; 10 or more is clearly different. */
export function deltaE2000(lab1: [number, number, number], lab2: [number, number, number]): number {
  const [L1, a1, b1] = lab1
  const [L2, a2, b2] = lab2
  const rad = Math.PI / 180
  const C1 = Math.hypot(a1, b1)
  const C2 = Math.hypot(a2, b2)
  const Cbar7 = ((C1 + C2) / 2) ** 7
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + 25 ** 7)))
  const a1p = (1 + G) * a1
  const a2p = (1 + G) * a2
  const C1p = Math.hypot(a1p, b1)
  const C2p = Math.hypot(a2p, b2)
  const hue = (b: number, a: number) => {
    if (a === 0 && b === 0) return 0
    const h = Math.atan2(b, a) / rad
    return h < 0 ? h + 360 : h
  }
  const h1p = hue(b1, a1p)
  const h2p = hue(b2, a2p)
  const dLp = L2 - L1
  const dCp = C2p - C1p
  let dhp = 0
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p
    if (dhp > 180) dhp -= 360
    else if (dhp < -180) dhp += 360
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad)
  const Lbarp = (L1 + L2) / 2
  const Cbarp = (C1p + C2p) / 2
  let hbarp = h1p + h2p
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hbarp += h1p + h2p < 360 ? 360 : -360
    hbarp /= 2
  }
  const T =
    1 -
    0.17 * Math.cos((hbarp - 30) * rad) +
    0.24 * Math.cos(2 * hbarp * rad) +
    0.32 * Math.cos((3 * hbarp + 6) * rad) -
    0.2 * Math.cos((4 * hbarp - 63) * rad)
  const dTheta = 30 * Math.exp(-(((hbarp - 275) / 25) ** 2))
  const Cbarp7 = Cbarp ** 7
  const Rc = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + 25 ** 7))
  const Sl = 1 + (0.015 * (Lbarp - 50) ** 2) / Math.sqrt(20 + (Lbarp - 50) ** 2)
  const Sc = 1 + 0.045 * Cbarp
  const Sh = 1 + 0.015 * Cbarp * T
  const Rt = -Math.sin(2 * dTheta * rad) * Rc
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))
}

/** Text or a border on a background, from the axe results or the palette. */
export interface ContrastPair {
  label: string
  fg: string
  bg: string
  /** The WCAG AA minimum: 4.5 for text, 3 for large text and borders. */
  min: number
  /** Page states the pair was seen in; empty for palette pairs, which apply everywhere. */
  states?: string[]
}

/** Two things the user tells apart partly by color, e.g. Play and Stop. */
export interface DistinctPair {
  label: string
  a: string
  b: string
  /** Other cues that tell them apart, so color isn't the only one. */
  otherCues: string
}

/** Below this CIEDE2000 difference, two colors are reported as hard to tell apart. */
export const MIN_DIFFERENCE = 10

export interface PaletteVars {
  [name: string]: string
}

/** Pairs on the page's gradients, which axe can't measure. Colors are palette variable names from `App.css`. */
export const GRADIENT_PAIRS = [
  { label: 'Title, lightest part, on the page glow', fg: '--accent-light', bg: '--bg-glow', min: 3 },
  { label: 'Play icon on the light top of its gradient', fg: '--on-accent', bg: '--accent-light', min: 4.5 },
  { label: 'Play icon on the middle of its gradient', fg: '--on-accent', bg: '--accent', min: 4.5 },
  { label: 'Stop icon on the light top of its gradient', fg: '--on-stop', bg: '--stop-light', min: 4.5 },
  { label: 'Stop icon on red', fg: '--on-stop', bg: '--stop', min: 4.5 },
  { label: 'Tagline and status line on the page glow', fg: '--muted', bg: '--bg-glow', min: 4.5 },
  { label: 'Tagline and status line on the page', fg: '--muted', bg: '--bg', min: 4.5 },
] as const

/** Things told apart partly by color. Colors are palette variable names from `App.css`. */
export const DISTINCT_PAIRS = [
  { label: 'Play button vs Stop button', a: '--accent', b: '--stop', otherCues: 'their icons (a triangle, a square)' },
  {
    label: 'Mute button on vs off',
    a: '--stop',
    b: '--panel',
    otherCues: 'filled when on, outlined when off; aria-pressed',
  },
  { label: 'Focus outline vs the panel', a: '--accent', b: '--panel', otherCues: 'none' },
  { label: 'Slider fill vs the panel', a: '--accent', b: '--panel', otherCues: 'the thumb position' },
  {
    label: 'Current beat highlight vs the panel',
    a: '--beat-highlight',
    b: '--panel',
    otherCues: 'the chart scrolls to keep its line in view',
  },
] as const

/** Reads `--name: #rrggbb;` declarations from the `:root` rule of a stylesheet. */
export function paletteFromCss(css: string): PaletteVars {
  const start = css.indexOf(':root {')
  if (start < 0) throw new Error('No :root rule')
  const block = css.slice(start, css.indexOf('}', start))
  const vars: PaletteVars = {}
  for (const m of block.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{3,6})\s*;/g)) vars[m[1]] = m[2]
  return vars
}

export function resolvePairs(palette: PaletteVars): { contrast: ContrastPair[]; distinct: DistinctPair[] } {
  const get = (name: string) => {
    const v = palette[name]
    if (!v) throw new Error(`${name} is not a #rrggbb color on :root`)
    return v
  }
  return {
    contrast: GRADIENT_PAIRS.map((p) => ({ label: p.label, fg: get(p.fg), bg: get(p.bg), min: p.min })),
    distinct: DISTINCT_PAIRS.map((p) => ({ label: p.label, a: get(p.a), b: get(p.b), otherCues: p.otherCues })),
  }
}

export interface ContrastResult extends ContrastPair {
  normal: number
  simulated: number
}

export interface DistinctResult extends DistinctPair {
  difference: number
}

export interface DeficiencyResult {
  deficiency: (typeof DEFICIENCIES)[number]
  elements: ContrastResult[]
  gradients: ContrastResult[]
  distinct: DistinctResult[]
}

const contrastUnder = (p: ContrastPair, d: Deficiency): ContrastResult => ({
  ...p,
  normal: contrast(parseColor(p.fg), parseColor(p.bg)),
  simulated: contrast(simulate(parseColor(p.fg), d), simulate(parseColor(p.bg), d)),
})

/** Every pair under every deficiency. */
export function checkColorBlindness(
  elements: ContrastPair[],
  gradients: ContrastPair[],
  distinct: DistinctPair[],
): DeficiencyResult[] {
  return DEFICIENCIES.map((deficiency) => ({
    deficiency,
    elements: elements.map((p) => contrastUnder(p, deficiency.id)),
    gradients: gradients.map((p) => contrastUnder(p, deficiency.id)),
    distinct: distinct.map((p) => ({
      ...p,
      difference: deltaE2000(
        toLab(simulate(parseColor(p.a), deficiency.id)),
        toLab(simulate(parseColor(p.b), deficiency.id)),
      ),
    })),
  }))
}

const failing = (r: ContrastResult) => r.simulated < r.min

/** The "Color blindness" section of the accessibility report. */
export function formatColorBlindness(results: DeficiencyResult[]): string {
  const fmt = (n: number) => n.toFixed(2)
  const where = (r: ContrastResult) => (r.states?.length ? ` _(${r.states.join(', ')})_` : '')
  const lines = [
    '## Color blindness',
    '',
    'Each color is simulated as seen with each type of color blindness (Machado, Oliveira & Fernandes 2009, full severity; achromatopsia as grayscale). Text and borders must still meet WCAG AA contrast; things told apart by color should keep a color difference (CIEDE2000) of at least ' +
      `${MIN_DIFFERENCE}.`,
    '',
    '| Type | Text below AA (page) | Text below AA (gradients) | Hard to tell apart |',
    '|---|---|---|---|',
    ...results.map(
      (r) =>
        `| ${r.deficiency.name} (${r.deficiency.description}) | ${r.elements.filter(failing).length} of ${r.elements.length} | ` +
        `${r.gradients.filter(failing).length} of ${r.gradients.length} | ` +
        `${r.distinct.filter((d) => d.difference < MIN_DIFFERENCE).length} of ${r.distinct.length} |`,
    ),
    '',
  ]
  for (const r of results) {
    lines.push(`### ${r.deficiency.name}`, '')
    const failures = [...r.elements, ...r.gradients].filter(failing)
    if (failures.length === 0) {
      const all = [...r.elements, ...r.gradients]
      const lowest = all.toSorted((a, b) => a.simulated / a.min - b.simulated / b.min)[0]
      lines.push(
        lowest
          ? `All text meets AA. Closest: ${lowest.label}${where(lowest)}, ${fmt(lowest.normal)} → ${fmt(lowest.simulated)} (needs ${lowest.min}).`
          : 'No text to check.',
      )
    } else {
      lines.push('Text below AA:', '')
      for (const f of failures)
        lines.push(
          `- ${f.label}${where(f)}: ${fmt(f.normal)} → **${fmt(f.simulated)}** (needs ${f.min}), \`${f.fg}\` on \`${f.bg}\``,
        )
    }
    lines.push('', '| Told apart by color | Difference | Other cues |', '|---|---|---|')
    for (const d of r.distinct) {
      const flag = d.difference < MIN_DIFFERENCE ? ` **(below ${MIN_DIFFERENCE})**` : ''
      lines.push(`| ${d.label} | ${d.difference.toFixed(1)}${flag} | ${d.otherCues} |`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

/** The parts of axe's color-contrast node data the check uses. */
interface ContrastData {
  fgColor?: string
  bgColor?: string
  expectedContrastRatio?: string
}

/** Text pairs from axe's color-contrast results (passes and violations), merged across states. */
export function pairsFromAxe(
  states: { state: string; rules: { id: string; nodes: { target: unknown[]; any?: { data?: unknown }[] }[] }[] }[],
): ContrastPair[] {
  const pairs = new Map<string, ContrastPair>()
  for (const { state, rules } of states) {
    for (const rule of rules.filter((r) => r.id === 'color-contrast')) {
      for (const node of rule.nodes) {
        const data = node.any?.[0]?.data as ContrastData | undefined
        if (!data?.fgColor || !data.bgColor) continue
        const label = `\`${node.target.map(String).join(' >> ')}\``
        const key = `${label}|${data.fgColor}|${data.bgColor}`
        const min = parseFloat(data.expectedContrastRatio ?? '4.5') || 4.5
        const pair = pairs.get(key) ?? { label, fg: data.fgColor, bg: data.bgColor, min, states: [] }
        if (!pair.states!.includes(state)) pair.states!.push(state)
        pairs.set(key, pair)
      }
    }
  }
  return [...pairs.values()]
}
