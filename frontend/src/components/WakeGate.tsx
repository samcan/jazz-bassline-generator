import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import type { WakeStatus } from '../serverWake'
import IconButton from './IconButton'

export interface WakeGateProps {
  status: WakeStatus
  onRetry: () => void
  children: ReactNode
}

const MESSAGES: Record<WakeStatus, { title: string; detail: string } | null> = {
  awake: null,
  waking: { title: 'Waking up the API server…', detail: 'This can take about a minute.' },
  failed: { title: "The API server didn't respond.", detail: 'It may be busy, or you may be offline.' },
}

/**
 * The panel, covered by a message while the API server wakes up. The covered
 * controls are inert: they can't be clicked, focused or read out.
 */
export default function WakeGate({ status, onRetry, children }: WakeGateProps) {
  const content = useRef<HTMLDivElement>(null)
  const lastFocused = useRef<Element | null>(null)
  const returnFocus = useRef<Element | null>(null)
  const message = MESSAGES[status]
  const covered = message !== null

  // Before the browser takes focus away from the covered controls, note where it was.
  useLayoutEffect(() => {
    if (!covered) return
    const focused = document.activeElement
    if (content.current?.contains(focused)) returnFocus.current = focused
    // Play is disabled while its request waits, which can already have taken its focus away.
    else if (focused === document.body) returnFocus.current = lastFocused.current
  }, [covered])

  // Give focus back, once the control is enabled again, unless it has moved on.
  // This runs after every render because the control may be enabled in a later one.
  useEffect(() => {
    const target = returnFocus.current
    if (covered || !(target instanceof HTMLElement) || target.matches(':disabled')) return
    returnFocus.current = null
    if (document.activeElement === document.body) target.focus()
  })

  return (
    <div className="panel">
      <div
        ref={content}
        inert={covered}
        onFocus={(e) => {
          lastFocused.current = e.target
        }}
      >
        {children}
      </div>
      <div className={covered ? 'wake-cover' : undefined}>
        <div className={covered ? 'wake-box' : undefined}>
          {/* Always on the page, so that screen readers announce it when its text changes. */}
          <div role="status" aria-label="API server">
            {message && (
              <>
                <p className="wake-title">{message.title}</p>
                <p className="wake-detail">{message.detail}</p>
              </>
            )}
          </div>
          {status === 'waking' && (
            <p className="wake-progress" aria-hidden="true">
              <span>◆</span>
              <span>◆</span>
              <span>◆</span>
            </p>
          )}
          {status === 'failed' && (
            <IconButton icon="retry" label="Try again" className="wake-retry" onClick={onRetry} />
          )}
        </div>
      </div>
    </div>
  )
}
