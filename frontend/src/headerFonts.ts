/** Fonts on trial for the page title. `family` is a CSS font-family list; Original keeps the page's serif. */
export interface HeaderFont {
  id: string
  name: string
  family?: string
}

export const HEADER_FONTS: HeaderFont[] = [
  { id: 'original', name: 'Original' },
  { id: 'limelight', name: 'Limelight', family: "'Limelight', serif" },
  { id: 'fascinate-inline', name: 'Fascinate Inline', family: "'Fascinate Inline', serif" },
  { id: 'notable', name: 'Notable', family: "'Notable', sans-serif" },
  { id: 'plaster', name: 'Plaster', family: "'Plaster', sans-serif" },
  { id: 'megrim', name: 'Megrim', family: "'Megrim', sans-serif" },
]

export const headerFont = (id: string): HeaderFont => HEADER_FONTS.find((f) => f.id === id) ?? HEADER_FONTS[0]
