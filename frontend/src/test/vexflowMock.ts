// Minimal stand-in for the VexFlow classes renderChart uses.
import { vi } from 'vitest'

export const BarlineType = { SINGLE: 1, DOUBLE: 2, END: 3 } as const

/** Records highlight rects and hands back real SVG groups. */
export class MockContext {
  rects: { x: number; y: number; w: number; h: number; fill: string }[] = []
  groups: SVGGElement[] = []
  private fill = 'black'
  private saved: string[] = []
  save() {
    this.saved.push(this.fill)
    return this
  }
  restore() {
    this.fill = this.saved.pop() ?? 'black'
    return this
  }
  setFillStyle(f: string) {
    this.fill = f
    return this
  }
  get fillStyle() {
    return this.fill
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.rects.push({ x, y, w, h, fill: this.fill })
    return this
  }
  openGroup(cls: string) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    g.setAttribute('class', `vf-${cls}`)
    this.groups.push(g)
    return g
  }
  closeGroup() {}
  scaled: [number, number] | null = null
  scale(x: number, y: number) {
    this.scaled = [x, y]
    return this
  }
}

export class Renderer {
  static Backends = { CANVAS: 1, SVG: 2 }
  static instances: Renderer[] = []
  width = 0
  height = 0
  readonly container: HTMLElement
  constructor(container: HTMLElement) {
    this.container = container
    Renderer.instances.push(this)
  }
  resize(w: number, h: number) {
    this.width = w
    this.height = h
    return this
  }
  readonly ctx = new MockContext()
  getContext() {
    return this.ctx
  }
}

export class Stave {
  static instances: Stave[] = []
  static defaultPadding = 22
  clef: string | null = null
  keySignature: string | null = null
  timeSignature: string | null = null
  section: string | null = null
  endBarType: number = BarlineType.SINGLE
  drawn = false
  readonly x: number
  readonly y: number
  readonly width: number
  constructor(x: number, y: number, width: number) {
    this.x = x
    this.y = y
    this.width = width
    Stave.instances.push(this)
  }
  addClef(c: string) {
    this.clef = c
    return this
  }
  addKeySignature(k: string) {
    this.keySignature = k
    return this
  }
  addTimeSignature(t: string) {
    this.timeSignature = t
    return this
  }
  setSection(s: string) {
    this.section = s
    return this
  }
  setEndBarType(t: number) {
    this.endBarType = t
    return this
  }
  getX() {
    return this.x
  }
  getNoteStartX() {
    const mods = [this.clef, this.keySignature, this.timeSignature].filter(Boolean).length
    return this.x + 10 + mods * 20
  }
  getNoteEndX() {
    return this.x + this.width - 10
  }
  getYForLine(line: number) {
    return this.y + 40 + line * 10
  }
  setContext() {
    return this
  }
  draw() {
    this.drawn = true
  }
}

export class ChordSymbol {
  static instances: ChordSymbol[] = []
  parts: string[] = []
  constructor() {
    ChordSymbol.instances.push(this)
  }
  addText(t: string) {
    this.parts.push(t)
    return this
  }
  addTextSuperscript(t: string) {
    this.parts.push(`^${t}`)
    return this
  }
  addGlyph(g: string) {
    this.parts.push(`[${g}]`)
    return this
  }
  addGlyphSuperscript(g: string) {
    this.parts.push(`^[${g}]`)
    return this
  }
  get text() {
    return this.parts.join('')
  }
}

export class StaveNote {
  static instances: StaveNote[] = []
  classes: string[] = []
  modifiers: ChordSymbol[] = []
  stemVisible = true
  readonly struct: { keys: string[]; duration: string; type?: string }
  readonly el: SVGGElement
  constructor(struct: { keys: string[]; duration: string; type?: string }) {
    this.struct = struct
    this.el = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    StaveNote.instances.push(this)
  }
  getStem() {
    return {
      setVisibility: (v: boolean) => {
        this.stemVisible = v
      },
    }
  }
  addClass(c: string) {
    this.classes.push(c)
    this.el.classList.add(c)
    return this
  }
  addModifier(m: ChordSymbol) {
    this.modifiers.push(m)
    return this
  }
  getSVGElement() {
    return this.el
  }
  stave: Stave | null = null
  index = 0
  setStave(s: Stave) {
    this.stave = s
    return this
  }
  /** Spread the four slashes evenly between the stave's note start and end. */
  private center() {
    const s = this.stave!
    const step = (s.getNoteEndX() - s.getNoteStartX()) / 4
    return s.getNoteStartX() + step * (this.index + 0.5)
  }
  getNoteHeadBeginX() {
    return this.center() - 5
  }
  getNoteHeadEndX() {
    return this.center() + 5
  }
}

export class Voice {
  static instances: Voice[] = []
  tickables: StaveNote[] = []
  drawn = false
  readonly time: unknown
  constructor(time: unknown) {
    this.time = time
    Voice.instances.push(this)
  }
  addTickables(t: StaveNote[]) {
    t.forEach((n, i) => (n.index = i))
    this.tickables.push(...t)
    return this
  }
  draw() {
    this.drawn = true
  }
}

export class Formatter {
  static instances: Formatter[] = []
  joinVoices = vi.fn(() => this)
  formatToStave = vi.fn(() => this)
  /** 20 px per slash, plus 25 px per chord symbol. */
  preCalculateMinTotalWidth(voices: Voice[]) {
    const notes = voices.flatMap((v) => v.tickables)
    return notes.length * 20 + notes.reduce((sum, n) => sum + n.modifiers.length * 25, 0)
  }
  constructor() {
    Formatter.instances.push(this)
  }
}

export function resetVexflowMock() {
  Renderer.instances = []
  Stave.instances = []
  StaveNote.instances = []
  ChordSymbol.instances = []
  Voice.instances = []
  Formatter.instances = []
}
