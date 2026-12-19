import { useEffect, useState, type ComponentProps } from 'react'
import { ICONS, type IconName } from './icons'

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children' | 'aria-label'> {
  icon: IconName
  /** What the button does: its name for screen readers, and its tooltip. */
  label: string
}

/** A button that shows an icon, with its name in a tooltip on hover and keyboard focus. */
export default function IconButton({ icon, label, className, ...button }: IconButtonProps) {
  // App.css shows the tooltip. Esc hides it, until the pointer or the focus leaves.
  const [pointed, setPointed] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (!pointed) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDismissed(true)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [pointed])

  const enter = () => setPointed(true)
  const leave = () => {
    setPointed(false)
    setDismissed(false)
  }

  return (
    <button
      type="button"
      {...button}
      className={className ? `icon-button ${className}` : 'icon-button'}
      aria-label={label}
      onMouseEnter={enter}
      onMouseLeave={leave}
      onFocus={enter}
      onBlur={leave}
    >
      {/* The package's own SVG files, unchanged. App.css sets their size and color. */}
      <span className={`icon icon-${icon}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[icon] }} />
      {!dismissed && (
        <span className="tooltip" aria-hidden="true">
          {label}
        </span>
      )}
    </button>
  )
}
