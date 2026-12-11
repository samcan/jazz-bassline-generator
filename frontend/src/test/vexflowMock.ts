// Minimal stand-in for the VexFlow classes renderChart uses.
import { vi } from 'vitest'

export const BarlineType = { SINGLE: 1, DOUBLE: 2, END: 3 } as const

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
  getContext() {
    return {}
  }
}

export class Stave {
  static instances: Stave[] = []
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
}

export const Formatter = {
  FormatAndDraw: vi.fn(),
}

export function resetVexflowMock() {
  Renderer.instances = []
  Stave.instances = []
  StaveNote.instances = []
  ChordSymbol.instances = []
  Formatter.FormatAndDraw.mockClear()
}
