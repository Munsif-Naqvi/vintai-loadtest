import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { recognizeAddress } from './geocoding'

const GARBAGE_ADDRESS_REAL_POSTAL_CODE = {
  address: 'ABCD ABCD',
  addressLine2: null,
  city: 'ABCD ABCD',
  state: null,
  postalCode: '54000',
  country: 'Pakistan',
  countryCode: 'PK',
}

function mockFetchOnce(jsonBody: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => jsonBody })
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

describe('recognizeAddress — partial_match bug fix (found via real testing, 2026-08-23)', () => {
  it('reproduces the exact reported bug scenario: garbage address+city with a real postal code/country previously came back "recognized" — now correctly does not', async () => {
    mockFetchOnce({
      status: 'OK',
      results: [
        {
          partial_match: true,
          formatted_address: 'Lahore, Punjab 54000, Pakistan',
        },
      ],
    })

    const result = await recognizeAddress(GARBAGE_ADDRESS_REAL_POSTAL_CODE)

    expect(result).toEqual({ status: 'not_recognized' })
  })

  it('a genuine full match (partial_match absent/false) is still correctly recognized', async () => {
    mockFetchOnce({
      status: 'OK',
      results: [{ formatted_address: '10 Downing Street, London SW1A 2AA, UK' }],
    })

    const result = await recognizeAddress({
      address: '10 Downing Street',
      addressLine2: null,
      city: 'London',
      state: null,
      postalCode: 'SW1A 2AA',
      country: 'United Kingdom',
      countryCode: 'GB',
    })

    expect(result).toEqual({ status: 'recognized' })
  })

  it('an explicit partial_match: false is treated the same as absent (still recognized)', async () => {
    mockFetchOnce({ status: 'OK', results: [{ partial_match: false }] })

    const result = await recognizeAddress(GARBAGE_ADDRESS_REAL_POSTAL_CODE)

    expect(result).toEqual({ status: 'recognized' })
  })

  it('only checks the TOP result (Google orders by relevance) — a partial_match on a later result does not affect the outcome', async () => {
    mockFetchOnce({
      status: 'OK',
      results: [{ partial_match: false }, { partial_match: true }],
    })

    const result = await recognizeAddress(GARBAGE_ADDRESS_REAL_POSTAL_CODE)

    expect(result).toEqual({ status: 'recognized' })
  })

  it('does not crash when partial_match is entirely absent from the response', async () => {
    mockFetchOnce({ status: 'OK', results: [{ formatted_address: 'somewhere' }] })

    const result = await recognizeAddress(GARBAGE_ADDRESS_REAL_POSTAL_CODE)

    expect(result).toEqual({ status: 'recognized' })
  })

  it('a result object with many other real Google fields is still accepted — passthrough, not rejected as malformed', async () => {
    mockFetchOnce({
      status: 'OK',
      results: [
        {
          partial_match: true,
          formatted_address: 'Lahore, Pakistan',
          place_id: 'ChIJ_some_real_looking_id',
          geometry: { location: { lat: 31.55, lng: 74.35 }, location_type: 'APPROXIMATE' },
          address_components: [],
          types: ['postal_code'],
        },
      ],
    })

    const result = await recognizeAddress(GARBAGE_ADDRESS_REAL_POSTAL_CODE)

    expect(result).toEqual({ status: 'not_recognized' })
  })
})