// Waiting for a sleeping API server. A free host stops the server when it's
// idle, and takes about a minute to start it again at the next request.
import { ApiError, fetchHealth } from './api'

/** A request unanswered for this long makes us ask whether the server is awake. */
export const SLOW_MS = 2000
/** A server that answers its first health check within this time isn't reported as waking. */
export const NOTICE_MS = 500
/** Time from the start of one health check to the start of the next. */
export const POLL_INTERVAL_MS = 3000
/** A health check unanswered for this long counts as failed. */
export const POLL_TIMEOUT_MS = 10_000
/** Stop checking after this long, until `retry()` is called. */
export const GIVE_UP_MS = 90_000
/** Once the server is awake, how long to wait for a request it was still holding before sending it again. */
export const HELD_MS = 10_000

/** `awake` also covers "not known to be asleep", which is where the app starts. */
export type WakeStatus = 'awake' | 'waking' | 'failed'
export type HealthCheck = (signal: AbortSignal) => Promise<boolean>

type Outcome<T> = { ok: true; value: T } | { ok: false; error: unknown }

/** One wait for the server, shared by every request that needs it. */
interface Wait {
  over: boolean
  done: Promise<void>
  finish: () => void
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const settle = <T>(promise: Promise<T>): Promise<Outcome<T>> =>
  promise.then(
    (value) => ({ ok: true, value }),
    (error: unknown) => ({ ok: false, error }),
  )

/** The promise's value, or null if it takes longer than `ms`. */
function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/**
 * Whether the API itself answered: with a result, or by refusing the request
 * (4xx). Network errors, 5xx errors and replies that aren't JSON could all
 * come from the host while the server sleeps.
 */
const answered = <T>(outcome: Outcome<T>) =>
  outcome.ok || (outcome.error instanceof ApiError && outcome.error.status < 500)

function unwrap<T>(outcome: Outcome<T>): T {
  if (outcome.ok) return outcome.value
  throw outcome.error
}

export class ServerWake {
  private status: WakeStatus = 'awake'
  private readonly listeners = new Set<() => void>()
  private wait: Wait | null = null
  private readonly check: HealthCheck

  constructor(check: HealthCheck = fetchHealth) {
    this.check = check
  }

  // Arrow functions, so that they can be passed to useSyncExternalStore.
  getStatus = (): WakeStatus => this.status

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /**
   * Send an API request. If the server seems to be asleep, wait until it's
   * awake and send the request once more. The request must be safe to repeat.
   */
  run = async <T>(request: () => Promise<T>): Promise<T> => {
    const attempt = settle(request())
    let outcome = await within(attempt, SLOW_MS)
    if (outcome && answered(outcome)) return unwrap(outcome)

    const wait = this.startWaiting()
    if (!outcome) {
      // The host may hold the request and pass it on once the server is awake.
      outcome = await Promise.race([attempt, wait.done.then(() => null)])
      outcome ??= await within(attempt, HELD_MS)
      if (outcome && answered(outcome)) {
        this.finish(wait)
        return unwrap(outcome)
      }
    }
    await wait.done
    return request()
  }

  /** Start checking again after giving up. The requests that were waiting carry on. */
  retry = (): void => {
    if (this.status !== 'failed' || !this.wait) return
    this.setStatus('waking')
    void this.poll(this.wait)
  }

  private startWaiting(): Wait {
    if (!this.wait) {
      let finish = () => {}
      const done = new Promise<void>((resolve) => {
        finish = resolve
      })
      this.wait = { over: false, done, finish }
      void this.poll(this.wait)
    }
    return this.wait
  }

  private async poll(wait: Wait): Promise<void> {
    const notice = setTimeout(() => {
      if (!wait.over) this.setStatus('waking')
    }, NOTICE_MS)
    const deadline = Date.now() + GIVE_UP_MS
    while (!wait.over) {
      const started = Date.now()
      const healthy = await this.isHealthy(Math.min(POLL_TIMEOUT_MS, deadline - started))
      clearTimeout(notice)
      if (wait.over) return
      if (healthy) {
        this.finish(wait)
        return
      }
      const next = Math.max(Date.now(), started + POLL_INTERVAL_MS)
      if (next >= deadline) {
        this.setStatus('failed')
        return
      }
      this.setStatus('waking')
      await delay(next - Date.now())
    }
  }

  private async isHealthy(timeout: number): Promise<boolean> {
    const controller = new AbortController()
    const outcome = await within(settle(this.check(controller.signal)), timeout)
    if (!outcome) controller.abort()
    return outcome?.ok === true && outcome.value
  }

  private finish(wait: Wait) {
    if (wait.over) return
    wait.over = true
    this.wait = null
    this.setStatus('awake')
    wait.finish()
  }

  private setStatus(status: WakeStatus) {
    if (status === this.status) return
    this.status = status
    for (const listener of this.listeners) listener()
  }
}
