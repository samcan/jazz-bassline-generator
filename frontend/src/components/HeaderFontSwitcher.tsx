import { HEADER_FONTS } from '../headerFonts'

interface Props {
  value: string
  onChange: (id: string) => void
}

/** Trial control: picks the font for the page title. */
export default function HeaderFontSwitcher({ value, onChange }: Props) {
  return (
    <label className="font-switcher">
      Header font
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {HEADER_FONTS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
    </label>
  )
}
