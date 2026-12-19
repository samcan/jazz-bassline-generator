import { useState } from 'react'
import { MAX_BARS, MAX_SECTION_LENGTH, addBar, deleteBar, sectionAt, setSection, type Form } from '../tune/edit'
import IconButton from './IconButton'

export interface BarToolsProps {
  form: Form
  /** The selected bar, counted from 0. */
  bar: number
  /** Reports the edited form, and the bar to select in it. */
  onChange: (form: Form, bar: number) => void
}

/** Adds and deletes bars around the selected one, and edits its section letter. */
export default function BarTools({ form, bar, onChange }: BarToolsProps) {
  const count = form.bars.length
  const full = count >= MAX_BARS
  const label = sectionAt(form, bar)
  // What's being typed, dropped if the bar or its letter changes in the meantime.
  const [draft, setDraft] = useState({ bar, label, text: label })
  const text = draft.bar === bar && draft.label === label ? draft.text : label

  const enterSection = () => {
    const edited = setSection(form, bar, text)
    if (edited === form) setDraft({ bar, label, text: label })
    else onChange(edited, bar)
  }

  // Limits use aria-disabled rather than disabled, which would drop the keyboard focus.
  return (
    <div className="bar-tools" role="group" aria-label="Bar tools">
      <span className="bar-number" role="status" aria-label="Selected bar">
        Bar {bar + 1} of {count}
        {full && ' (the most)'}
      </span>
      <IconButton
        icon="add-before"
        label="Add before"
        className="chart-button"
        aria-disabled={full}
        onClick={() => !full && onChange(addBar(form, bar), bar)}
      />
      <IconButton
        icon="add-after"
        label="Add after"
        className="chart-button"
        aria-disabled={full}
        onClick={() => !full && onChange(addBar(form, bar + 1), bar + 1)}
      />
      <IconButton
        icon="delete-bar"
        label="Delete bar"
        className="chart-button"
        aria-disabled={count <= 1}
        onClick={() => count > 1 && onChange(deleteBar(form, bar), Math.min(bar, count - 2))}
      />
      <label className="section-field">
        Section
        <input
          type="text"
          className="section-box"
          aria-description="A letter for the section that starts on this bar. Leave it empty for none."
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="done"
          maxLength={MAX_SECTION_LENGTH}
          value={text}
          onChange={(e) => setDraft({ bar, label, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') enterSection()
            else if (e.key === 'Escape') setDraft({ bar, label, text: label })
          }}
          onBlur={enterSection}
        />
      </label>
    </div>
  )
}
