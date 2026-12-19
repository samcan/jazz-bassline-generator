import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { WakeStatus } from '../serverWake'
import WakeGate from './WakeGate'

function setup(initial: WakeStatus, disabled = false) {
  const onRetry = vi.fn()
  const view = (status: WakeStatus, off = false) => (
    <>
      <WakeGate status={status} onRetry={onRetry}>
        <button disabled={off}>Inside</button>
      </WakeGate>
      <a href="#x">Outside</a>
    </>
  )
  const { rerender } = render(view(initial, disabled))
  return { onRetry, show: (status: WakeStatus, off?: boolean) => rerender(view(status, off)) }
}

const inside = () => screen.getByText('Inside')
const region = () => screen.getByRole('status', { name: 'API server' })

describe('WakeGate', () => {
  it('shows only its contents while the server is awake', () => {
    setup('awake')
    expect(inside().closest('[inert]')).toBeNull()
    expect(region()).toBeEmptyDOMElement()
    expect(screen.queryByText('◆')).not.toBeInTheDocument()
  })

  it('announces the message in a region that was already on the page', () => {
    const { show } = setup('awake')
    const before = region()
    show('waking')
    expect(region()).toBe(before)
    expect(before).toHaveTextContent(/Waking up the API server…\s*This can take about a minute\./)
    expect(inside().closest('[inert]')).not.toBeNull()
    expect(before.closest('[inert]')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('has a Try again button after giving up', async () => {
    const { onRetry } = setup('failed')
    expect(region()).toHaveTextContent("The API server didn't respond.")
    expect(inside().closest('[inert]')).not.toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('returns focus to the control that had it, once it is enabled', () => {
    const { show } = setup('awake')
    act(() => inside().focus())
    show('waking', true)
    act(() => inside().blur()) // browsers take focus away from inert controls
    show('awake', true)
    expect(document.body).toHaveFocus()
    show('awake', false)
    expect(inside()).toHaveFocus()
  })

  it('leaves focus alone if it has moved on, or was never in the panel', () => {
    const { show } = setup('awake')
    show('waking')
    show('awake')
    expect(document.body).toHaveFocus()
    act(() => inside().focus())
    show('waking')
    act(() => screen.getByText('Outside').focus())
    show('awake')
    expect(screen.getByText('Outside')).toHaveFocus()
  })
})
