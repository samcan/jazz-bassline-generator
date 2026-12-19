import { useEffect, useRef, useState } from 'react'
import { MAX_NAME_LENGTH } from '../tune/storage'
import IconButton from './IconButton'

export interface NameDialogProps {
  title: string
  initial: string
  /** Use the name. Returns what's wrong, to show in the dialog, or null when it worked. */
  onSubmit: (name: string) => string | null
  onClose: () => void
}

/** Asks for a tune's name. It opens as soon as it's on the page. */
export default function NameDialog({ title, initial, onSubmit, onClose }: NameDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(initial)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    dialog.current?.showModal()
    input.current?.focus()
    input.current?.select()
  }, [])

  return (
    // Closing, by any means, gives focus back to the button that opened it.
    <dialog ref={dialog} className="name-dialog" aria-labelledby="name-title" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const found = onSubmit(name.trim())
          setProblem(found)
          if (found === null) dialog.current?.close()
          else input.current?.focus()
        }}
      >
        <h2 id="name-title">{title}</h2>
        <label className="field">
          <span>Name</span>
          <input
            ref={input}
            type="text"
            className="name-box"
            autoComplete="off"
            maxLength={MAX_NAME_LENGTH}
            aria-invalid={problem !== null}
            aria-describedby="name-problem"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <p id="name-problem" className="name-problem" role="alert">
          {problem}
        </p>
        <div className="name-buttons">
          <IconButton icon="close" label="Cancel" className="chart-button" onClick={() => dialog.current?.close()} />
          <IconButton type="submit" icon="done" label="Save" className="chart-button primary" />
        </div>
      </form>
    </dialog>
  )
}
