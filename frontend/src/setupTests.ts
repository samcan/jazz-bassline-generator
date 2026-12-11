import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => cleanup())

// jsdom has no <dialog> support. This stand-in follows the browser: showModal
// opens the dialog and puts focus in it, Escape fires a cancelable "cancel"
// and then closes, and close fires "close" and returns focus to where it was.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  const previousFocus = new WeakMap<HTMLDialogElement, Element | null>()

  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    if (this.open) return
    previousFocus.set(this, document.activeElement)
    this.setAttribute('open', '')
    this.querySelector<HTMLElement>('button, [href], input, select, textarea, [tabindex]')?.focus()
  }

  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    if (!this.open) return
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
    const target = previousFocus.get(this)
    if (target instanceof HTMLElement) target.focus()
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    const dialog = [...document.querySelectorAll('dialog[open]')].at(-1) as HTMLDialogElement | undefined
    if (dialog && dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close()
  })
}
