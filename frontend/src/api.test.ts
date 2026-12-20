import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  fetchBassline,
  fetchChart,
  fetchChordTypes,
  fetchHealth,
  fetchPresets,
  fetchThirdPartyNotices,
} from './api'

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue(
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
      statusText: status === 200 ? 'OK' : 'Error',
      headers: { 'Content-Type': 'application/json' },
    }),
  )
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => vi.unstubAllGlobals())

describe('fetchHealth', () => {
  it('GETs /api/health, uncached, and recognizes the reply', async () => {
    const fn = mockFetch(200, { status: 'ok' })
    const { signal } = new AbortController()
    await expect(fetchHealth(signal)).resolves.toBe(true)
    expect(fn).toHaveBeenCalledWith('/api/health', { cache: 'no-store', signal })
  })

  it.each([{ status: 'starting' }, {}, null])('is false for other JSON: %j', async (body) => {
    mockFetch(200, body)
    await expect(fetchHealth()).resolves.toBe(false)
  })

  it('rejects for an HTML page, even with status 200, and for an error status', async () => {
    mockFetch(200, '<!doctype html><title>Loading</title>')
    await expect(fetchHealth()).rejects.toThrow()
    mockFetch(503, '')
    await expect(fetchHealth()).rejects.toMatchObject({ status: 503 })
  })
})

describe('fetchPresets', () => {
  it('GETs /api/presets and returns the list', async () => {
    const presets = [{ id: 'blues-f', name: 'Blues', default_key: 'F', bars_count: 12 }]
    const fn = mockFetch(200, presets)
    await expect(fetchPresets()).resolves.toEqual(presets)
    expect(fn).toHaveBeenCalledWith('/api/presets')
  })

  it('throws ApiError on failure', async () => {
    mockFetch(500, { detail: 'boom' })
    await expect(fetchPresets()).rejects.toMatchObject({ name: 'ApiError', status: 500 })
  })
})

describe('fetchChordTypes', () => {
  it('GETs /api/chord-types and returns the list', async () => {
    const types = [{ quality: 'maj', suffixes: ['', 'maj'], notes: [0, 4, 7] }]
    const fn = mockFetch(200, types)
    await expect(fetchChordTypes()).resolves.toEqual(types)
    expect(fn).toHaveBeenCalledWith('/api/chord-types')
  })
})

describe('fetchBassline', () => {
  const response = {
    preset_id: 'blues-f',
    key: 'F',
    seed: 1,
    beats_per_bar: 4,
    form_bars: 12,
    choruses: 1,
    notes: [{ chorus: 0, bar: 0, beat: 0, midi: 41, duration_beats: 1 }],
  }

  it('POSTs a snake_case body', async () => {
    const fn = mockFetch(200, response)
    const result = await fetchBassline({ presetId: 'blues-f', key: 'F', choruses: 2, seed: 7 })
    expect(result).toEqual(response)
    const [url, init] = fn.mock.calls[0]
    expect(url).toBe('/api/bassline')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(JSON.parse(init.body)).toEqual({ preset_id: 'blues-f', key: 'F', choruses: 2, seed: 7 })
  })

  it('sends the bars of a custom tune instead of a preset', async () => {
    const fn = mockFetch(200, response)
    const bars = [[{ symbol: 'F9', beats: 4 }], [{ symbol: null, beats: 4 }]]
    await fetchBassline({ presetId: 'custom', bars, key: 'F', choruses: 1 })
    expect(JSON.parse(fn.mock.calls[0][1].body)).toEqual({ bars, key: 'F', choruses: 1 })
  })

  it('asks for an ending only when told to', async () => {
    const bodyFor = async (ending?: boolean) => {
      const fn = mockFetch(200, response)
      await fetchBassline({ presetId: 'blues-f', key: 'F', choruses: 1, ending })
      return JSON.parse(fn.mock.calls[0][1].body)
    }
    expect(await bodyFor(true)).toHaveProperty('ending', true)
    expect(await bodyFor(false)).not.toHaveProperty('ending')
    expect(await bodyFor()).not.toHaveProperty('ending')
  })

  it('omits the seed when not given', async () => {
    const fn = mockFetch(200, response)
    await fetchBassline({ presetId: 'blues-f', key: 'F', choruses: 1 })
    expect(JSON.parse(fn.mock.calls[0][1].body)).not.toHaveProperty('seed')
  })

  it('surfaces the server detail on 404', async () => {
    mockFetch(404, { detail: 'Unknown preset: x' })
    const err = await fetchBassline({ presetId: 'x', key: 'F', choruses: 1 }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(404)
    expect(err.message).toContain('Unknown preset')
  })

  it('handles a non-JSON error body', async () => {
    mockFetch(502, 'Bad gateway')
    await expect(fetchBassline({ presetId: 'blues-f', key: 'F', choruses: 1 })).rejects.toMatchObject({
      status: 502,
    })
  })
})

describe('fetchThirdPartyNotices', () => {
  it('GETs the notices file from the app base URL', async () => {
    const notices = { packages: [{ name: 'react', version: '19.0.0', license: 'MIT', licenseText: 'text' }] }
    const fn = mockFetch(200, notices)
    await expect(fetchThirdPartyNotices()).resolves.toEqual(notices)
    expect(fn).toHaveBeenCalledWith('/third-party-notices.json')
  })

  it('throws ApiError when the file is missing', async () => {
    mockFetch(404, 'Not Found')
    await expect(fetchThirdPartyNotices()).rejects.toMatchObject({ name: 'ApiError', status: 404 })
  })
})

describe('fetchChart', () => {
  const chart = {
    preset_id: 'blues-f',
    key: 'D',
    sections: [{ label: '', start_bar: 0 }],
    bars: [[{ symbol: 'D7', beats: 4 }]],
  }

  it('GETs /api/chart with encoded query params', async () => {
    const fn = mockFetch(200, chart)
    await expect(fetchChart('blues-f', 'D')).resolves.toEqual(chart)
    expect(fn).toHaveBeenCalledWith('/api/chart?preset_id=blues-f&key=D')
  })

  it('encodes sharps', async () => {
    const fn = mockFetch(200, chart)
    await fetchChart('blues-f', 'F#')
    expect(fn).toHaveBeenCalledWith('/api/chart?preset_id=blues-f&key=F%23')
  })

  it('throws ApiError with the server detail', async () => {
    mockFetch(404, { detail: 'Unknown preset: x' })
    await expect(fetchChart('x', 'F')).rejects.toMatchObject({
      status: 404,
      message: expect.stringContaining('Unknown preset'),
    })
  })
})
