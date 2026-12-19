import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import {
  GIVE_UP_MS,
  HELD_MS,
  NOTICE_MS,
  POLL_INTERVAL_MS,
  POLL_TIMEOUT_MS,
  SLOW_MS,
  ServerWake,
  type HealthCheck,
} from './serverWake'

const never = <T>() => new Promise<T>(() => {})
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)

/** A server that fails its health checks until `up` is set. */
function sleepingServer() {
  const server = { up: false, check: vi.fn<HealthCheck>() }
  server.check.mockImplementation(async () => {
    if (!server.up) throw new ApiError(503, 'asleep')
    return true
  })
  const wake = new ServerWake(server.check)
  const statuses: string[] = []
  wake.subscribe(() => statuses.push(wake.getStatus()))
  return { server, wake, statuses }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('a server that is awake', () => {
  it('returns a prompt reply without checking its health', async () => {
    const { server, wake, statuses } = sleepingServer()
    await expect(wake.run(async () => 'tunes')).resolves.toBe('tunes')
    await advance(GIVE_UP_MS)
    expect(server.check).not.toHaveBeenCalled()
    expect(statuses).toEqual([])
  })

  it('passes on a 4xx error without repeating the request', async () => {
    const { server, wake } = sleepingServer()
    const request = vi.fn().mockRejectedValue(new ApiError(404, 'Unknown preset'))
    await expect(wake.run(request)).rejects.toMatchObject({ status: 404 })
    expect(request).toHaveBeenCalledTimes(1)
    expect(server.check).not.toHaveBeenCalled()
  })

  it('repeats a request after a brief problem, without reporting that the server is waking', async () => {
    const { server, wake, statuses } = sleepingServer()
    server.up = true
    const request = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue('tunes')
    await expect(wake.run(request)).resolves.toBe('tunes')
    expect(statuses).toEqual([])
  })

  it('reports an error that happens again', async () => {
    const { server, wake } = sleepingServer()
    server.up = true
    const request = vi.fn().mockRejectedValue(new ApiError(500, 'bug'))
    await expect(wake.run(request)).rejects.toMatchObject({ status: 500 })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('waits for a slow request without repeating it or reporting that the server is waking', async () => {
    const { server, wake, statuses } = sleepingServer()
    server.up = true
    const request = vi.fn(() => new Promise((r) => setTimeout(() => r('line'), SLOW_MS + 3000)))
    const result = wake.run(request)
    await advance(SLOW_MS + 3000)
    await expect(result).resolves.toBe('line')
    expect(request).toHaveBeenCalledTimes(1)
    expect(statuses).toEqual([])
  })
})

describe('a sleeping server', () => {
  it.each([
    ['a 503 error', new ApiError(503, 'Service Unavailable')],
    ['a network error', new TypeError('Failed to fetch')],
    ['an HTML page with status 200', new SyntaxError("Unexpected token '<'")],
  ])('waits after %s, then repeats the request', async (_what, error) => {
    const { server, wake, statuses } = sleepingServer()
    const request = vi.fn().mockRejectedValueOnce(error).mockResolvedValue('tunes')
    const result = wake.run(request)
    await advance(30_000)
    expect(wake.getStatus()).toBe('waking')
    expect(request).toHaveBeenCalledTimes(1)
    server.up = true
    await advance(POLL_INTERVAL_MS)
    await expect(result).resolves.toBe('tunes')
    expect(request).toHaveBeenCalledTimes(2)
    expect(statuses).toEqual(['waking', 'awake'])
  })

  it('uses the answer to a request that the host held', async () => {
    const { server, wake, statuses } = sleepingServer()
    server.check.mockImplementation(() => never())
    const request = vi.fn(() => new Promise((r) => setTimeout(() => r('tunes'), 50_000)))
    const result = wake.run(request)
    await advance(SLOW_MS + NOTICE_MS - 1)
    expect(wake.getStatus()).toBe('awake')
    await advance(1)
    expect(wake.getStatus()).toBe('waking')
    await advance(50_000)
    await expect(result).resolves.toBe('tunes')
    expect(request).toHaveBeenCalledTimes(1)
    expect(statuses).toEqual(['waking', 'awake'])
    // The checks stop too.
    const checks = server.check.mock.calls.length
    await advance(GIVE_UP_MS)
    expect(server.check).toHaveBeenCalledTimes(checks)
    expect(wake.getStatus()).toBe('awake')
  })

  it('repeats a held request that fails before the server is awake', async () => {
    const { server, wake } = sleepingServer()
    const request = vi
      .fn()
      .mockImplementationOnce(() => new Promise((_, reject) => setTimeout(() => reject(new ApiError(502, '')), 20_000)))
      .mockResolvedValue('tunes')
    const result = wake.run(request)
    await advance(25_000)
    expect(request).toHaveBeenCalledTimes(1)
    server.up = true
    await advance(POLL_INTERVAL_MS)
    await expect(result).resolves.toBe('tunes')
  })

  it('repeats a held request that is never answered, some time after the server is awake', async () => {
    const { server, wake } = sleepingServer()
    const request = vi
      .fn()
      .mockImplementationOnce(() => never())
      .mockResolvedValue('tunes')
    const result = wake.run(request)
    await advance(20_000)
    server.up = true
    await advance(POLL_INTERVAL_MS + HELD_MS)
    await expect(result).resolves.toBe('tunes')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('shares one wait between requests', async () => {
    const { server, wake } = sleepingServer()
    const failing = () => vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue('ok')
    const results = Promise.all([wake.run(failing()), wake.run(failing())])
    await advance(0)
    expect(server.check).toHaveBeenCalledTimes(1)
    server.up = true
    await advance(POLL_INTERVAL_MS)
    await expect(results).resolves.toEqual(['ok', 'ok'])
    expect(server.check).toHaveBeenCalledTimes(2)
  })

  it('does not count another JSON reply as awake', async () => {
    const { server, wake } = sleepingServer()
    server.check.mockResolvedValue(false)
    void wake.run(vi.fn().mockRejectedValue(new TypeError('offline')))
    await advance(POLL_INTERVAL_MS * 3)
    expect(wake.getStatus()).toBe('waking')
  })

  it('abandons a health check that is not answered, and checks again', async () => {
    const { server, wake } = sleepingServer()
    server.check.mockImplementation(() => never())
    void wake.run(vi.fn().mockRejectedValue(new TypeError('offline')))
    await advance(POLL_TIMEOUT_MS - 1)
    expect(server.check).toHaveBeenCalledTimes(1)
    expect(server.check.mock.calls[0][0].aborted).toBe(false)
    await advance(1)
    expect(server.check.mock.calls[0][0].aborted).toBe(true)
    await advance(1) // the next check follows at once
    expect(server.check).toHaveBeenCalledTimes(2)
  })
})

describe('giving up', () => {
  it.each([
    ['fail', () => Promise.reject(new ApiError(503, ''))],
    ['are never answered', () => never<boolean>()],
  ])('stops after about 90 seconds when checks %s', async (_what, check) => {
    const { server, wake } = sleepingServer()
    server.check.mockImplementation(check)
    void wake.run(vi.fn().mockRejectedValue(new TypeError('offline')))
    await advance(GIVE_UP_MS - POLL_INTERVAL_MS - 1)
    expect(wake.getStatus()).toBe('waking')
    await advance(POLL_INTERVAL_MS + 1)
    expect(wake.getStatus()).toBe('failed')
    const checks = server.check.mock.calls.length
    await advance(GIVE_UP_MS)
    expect(server.check).toHaveBeenCalledTimes(checks)
  })

  it('carries on with the waiting request after retry()', async () => {
    const { server, wake, statuses } = sleepingServer()
    const request = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue('tunes')
    const result = wake.run(request)
    await advance(GIVE_UP_MS)
    expect(wake.getStatus()).toBe('failed')
    server.up = true
    wake.retry()
    await expect(result).resolves.toBe('tunes')
    expect(statuses).toEqual(['waking', 'failed', 'waking', 'awake'])
  })

  it('ignores retry() unless it has given up', async () => {
    const { server, wake } = sleepingServer()
    wake.retry()
    void wake.run(vi.fn().mockRejectedValue(new TypeError('offline')))
    await advance(0)
    wake.retry()
    await advance(0)
    expect(server.check).toHaveBeenCalledTimes(1)
  })
})
