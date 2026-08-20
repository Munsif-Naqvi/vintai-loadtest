import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { recognizeAddress } from './geocoding'

const VALID_UK_ADDRESS = {
  address: '10 Downing Street',
  addressLine2: null,
  city: 'London',
  state: null,
  postalCode: 'SW1A 2AA',
  country: 'United Kingdom',
  countryCode: 'GB',
}

function mockFetchOnce(response: { ok: boolean; status?: number; json?: () => Promise<unknown> }) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: response.ok,
      status: response.status ?? (response.ok ? 200 : 500),
      json: response.json ?? (async () => ({})),
    })
  )
}

beforeEach(() => {
  vi.stubEnv('GOOGLE_MAPS_API_KEY', 'test-api-key-123')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('recognizeAddress — recognized valid address', () => {
  it('returns recognized for an OK status with at least one result', async () => {
    mockFetchOnce({
      ok: true,
      json: async () => ({ status: 'OK', results: [{ formatted_address: 'anything' }] }),
    })

    const result = await recognizeAddress(VALID_UK_ADDRESS)

    expect(result).toEqual({ status: 'recognized' })
  })

  it('sends the assembled address, the components=country:XX restriction, and the API key — never exposing the key beyond this call', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'OK', results: [{}] }),
    })
    vi.stubGlobal('fetch', fetchSpy)

    await recognizeAddress(VALID_UK_ADDRESS)

    const calledUrl = new URL(fetchSpy.mock.calls[0][0] as string)
    expect(calledUrl.hostname).toBe('maps.googleapis.com')
    expect(calledUrl.searchParams.get('key')).toBe('test-api-key-123')
    expect(calledUrl.searchParams.get('components')).toBe('country:GB')
    expect(calledUrl.searchParams.get('address')).toContain('10 Downing Street')
    expect(calledUrl.searchParams.get('address')).toContain('London')
    expect(calledUrl.searchParams.get('address')).toContain('United Kingdom')
  })

  it('includes address line 2 in the assembled address string when supplied', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'OK', results: [{}] }),
    })
    vi.stubGlobal('fetch', fetchSpy)

    await recognizeAddress({ ...VALID_UK_ADDRESS, addressLine2: 'Flat 3B' })

    const calledUrl = new URL(fetchSpy.mock.calls[0][0] as string)
    expect(calledUrl.searchParams.get('address')).toContain('Flat 3B')
  })
})

describe('recognizeAddress — unrecognized address', () => {
  it('returns not_recognized for a genuine ZERO_RESULTS response — this is the only case that blocks checkout', async () => {
    mockFetchOnce({ ok: true, json: async () => ({ status: 'ZERO_RESULTS', results: [] }) })

    const result = await recognizeAddress({
      ...VALID_UK_ADDRESS,
      address: 'asdkjfhaksjdfh nonexistent place',
    })

    expect(result).toEqual({ status: 'not_recognized' })
  })

  it('also treats an OK status with an empty results array as not_recognized, not a crash', async () => {
    mockFetchOnce({ ok: true, json: async () => ({ status: 'OK', results: [] }) })

    const result = await recognizeAddress(VALID_UK_ADDRESS)

    expect(result.status).not.toBe('recognized')
  })
})

describe('recognizeAddress — Google API failure (fails OPEN, does not block checkout)', () => {
  it('a network error/timeout returns unavailable, not not_recognized', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network unreachable')))

    const result = await recognizeAddress(VALID_UK_ADDRESS)

    expect(result).toEqual({ status: 'unavailable', reason: 'network_error' })
  })

  it('a non-OK HTTP status returns unavailable', async () => {
    mockFetchOnce({ ok: false, status: 503 })

    const result = await recognizeAddress(VALID_UK_ADDRESS)

    expect(result).toEqual({ status: 'unavailable', reason: 'http_503' })
  })

  it('OVER_QUERY_LIMIT (quota exhausted) returns unavailable, not not_recognized', async () => {
    mockFetchOnce({ ok: true, json: async () => ({ status: 'OVER_QUERY_LIMIT', results: [] }) })

    const result = await recognizeAddress(VALID_UK_ADDRESS)

    expect(result).toEqual({ status: 'unavailable', reason: 'google_status_over_query_limit' })
  })

  it('REQUEST_DENIED returns unavailable', async () => {
    mockFetchOnce({ ok: true, json: async () => ({ status: 'REQUEST_DENIED', results: [] }) })

    const result = await recognizeAddress(VALID_UK_ADDRESS)

    expect(result).toEqual({ status: 'unavailable', reason: 'google_status_request_denied' })
  })
})

describe('recognizeAddress — missing API key', () => {
  it('returns unavailable without ever calling fetch at all', async () => {
    vi.stubEnv('GOOGLE_MAPS_API_KEY', '')
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const result = await recognizeAddress(VALID_UK_ADDRESS)

    expect(result).toEqual({ status: 'unavailable', reason: 'missing_api_key' })
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('recognizeAddress — malformed/empty Google response', () => {
  it('a response missing the status field entirely is treated as malformed, not crashed on', async () => {
    mockFetchOnce({ ok: true, json: async () => ({ results: [] }) })

    const result = await recognizeAddress(VALID_UK_ADDRESS)

    expect(result).toEqual({ status: 'unavailable', reason: 'malformed_response' })
  })

  it('a completely empty object response is handled safely', async () => {
    mockFetchOnce({ ok: true, json: async () => ({}) })

    const result = await recognizeAddress(VALID_UK_ADDRESS)

    expect(result).toEqual({ status: 'unavailable', reason: 'malformed_response' })
  })

  it('a response body that is not valid JSON at all does not throw', async () => {
    mockFetchOnce({
      ok: true,
      json: async () => {
        throw new SyntaxError('Unexpected token in JSON')
      },
    })

    const result = await recognizeAddress(VALID_UK_ADDRESS)

    expect(result).toEqual({ status: 'unavailable', reason: 'malformed_response' })
  })
})

describe('recognizeAddress — international address', () => {
  it('a non-UK address uses its own country code in the components restriction', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'OK', results: [{}] }),
    })
    vi.stubGlobal('fetch', fetchSpy)

    const result = await recognizeAddress({
      address: 'Unter den Linden 1',
      addressLine2: null,
      city: 'Berlin',
      state: null,
      postalCode: '10117',
      country: 'Germany',
      countryCode: 'DE',
    })

    expect(result).toEqual({ status: 'recognized' })
    const calledUrl = new URL(fetchSpy.mock.calls[0][0] as string)
    expect(calledUrl.searchParams.get('components')).toBe('country:DE')
    expect(calledUrl.searchParams.get('address')).toContain('Germany')
  })

  it('an address with a state/province (e.g. a US-style address) includes it in the assembled string', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'OK', results: [{}] }),
    })
    vi.stubGlobal('fetch', fetchSpy)

    await recognizeAddress({
      address: '1600 Amphitheatre Parkway',
      addressLine2: null,
      city: 'Mountain View',
      state: 'California',
      postalCode: '94043',
      country: 'United States',
      countryCode: 'US',
    })

    const calledUrl = new URL(fetchSpy.mock.calls[0][0] as string)
    expect(calledUrl.searchParams.get('address')).toContain('California')
    expect(calledUrl.searchParams.get('components')).toBe('country:US')
  })
})

describe('recognizeAddress — optional address line 2/region handling', () => {
  it('omits null addressLine2/state cleanly from the assembled address string rather than sending "null"', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'OK', results: [{}] }),
    })
    vi.stubGlobal('fetch', fetchSpy)

    await recognizeAddress({
      address: 'Some Street 1',
      addressLine2: null,
      city: 'Some City',
      state: null,
      postalCode: '00000',
      country: 'Some Country',
      countryCode: 'XX',
    })

    const calledUrl = new URL(fetchSpy.mock.calls[0][0] as string)
    const assembled = calledUrl.searchParams.get('address') ?? ''
    expect(assembled).not.toContain('null')
    expect(assembled).not.toContain('undefined')
  })

  it('still functions correctly when only the required fields are present', async () => {
    mockFetchOnce({ ok: true, json: async () => ({ status: 'OK', results: [{}] }) })

    const result = await recognizeAddress({
      address: 'Minimal Address',
      addressLine2: null,
      city: 'City',
      state: null,
      postalCode: '00000',
      country: 'Country',
      countryCode: 'XX',
    })

    expect(result).toEqual({ status: 'recognized' })
  })
})