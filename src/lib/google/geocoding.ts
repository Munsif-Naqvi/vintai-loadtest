import { z } from 'zod'

// Server-only. GOOGLE_MAPS_API_KEY must never be NEXT_PUBLIC_ or imported
// by a Client Component.

const GEOCODE_ENDPOINT = 'https://maps.googleapis.com/maps/api/geocode/json'

// fetch() has no default timeout; without one an unresponsive Google
// would hang checkout and bypass the fail-open handling.
const REQUEST_TIMEOUT_MS = 5000

export interface AddressToRecognize {
  address: string
  addressLine2: string | null
  city: string
  state: string | null
  postalCode: string | null
  // Display name goes into the free-text address; the ISO code goes into
  // `components=country:XX` to disambiguate (Paris, FR vs Paris, TX).
  country: string
  countryCode: string
}

// 'reason' is for logging only, never shown to the buyer.
export type AddressRecognitionOutcome =
  | { status: 'recognized' }
  | { status: 'not_recognized' }
  | { status: 'unavailable'; reason: string }

// Only the fields we read. partial_match matters: Google can return OK
// while ignoring most of the address (e.g. matching only postcode +
// country). .passthrough() so the full real response isn't rejected.
const geocodeResponseSchema = z.object({
  status: z.string(),
  results: z
    .array(z.object({ partial_match: z.boolean().optional() }).passthrough())
    .default([]),
})

function buildAddressString(input: AddressToRecognize): string {
  return [input.address, input.addressLine2, input.city, input.state, input.postalCode, input.country]
    .filter((part): part is string => Boolean(part && part.trim().length > 0))
    .join(', ')
}

function getApiKey(): string | null {
  const key = process.env.GOOGLE_MAPS_API_KEY
  return key && key.length > 0 ? key : null
}

// Recognition layer on top of already-validated input (shippingSchema
// does all format validation). Only a genuine ZERO_RESULTS or partial
// match gives 'not_recognized'. Missing key, network errors, bad HTTP or
// JSON, and any other Google status give 'unavailable', so checkout
// proceeds rather than blocking a buyer over a third-party problem.
export async function recognizeAddress(
  input: AddressToRecognize
): Promise<AddressRecognitionOutcome> {
  const apiKey = getApiKey()

  if (!apiKey) {
    console.error(
      'GOOGLE_MAPS_API_KEY is not configured — address recognition skipped, checkout proceeds without it.'
    )
    return { status: 'unavailable', reason: 'missing_api_key' }
  }

  const addressString = buildAddressString(input)

  const url = new URL(GEOCODE_ENDPOINT)
  url.searchParams.set('address', addressString)
  url.searchParams.set('components', `country:${input.countryCode}`)
  url.searchParams.set('key', apiKey)

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetch(url.toString(), { signal: controller.signal })
  } catch (error) {
    console.error('Google Geocoding API request failed (network error or timeout):', error)
    return { status: 'unavailable', reason: 'network_error' }
  } finally {
    clearTimeout(timeout)
  }

  if (!response.ok) {
    console.error(`Google Geocoding API returned HTTP ${response.status}`)
    return { status: 'unavailable', reason: `http_${response.status}` }
  }

  let body: unknown
  try {
    body = await response.json()
  } catch (error) {
    console.error('Google Geocoding API returned a non-JSON/malformed response:', error)
    return { status: 'unavailable', reason: 'malformed_response' }
  }

  // Validate the response shape before reading anything.
  const parsed = geocodeResponseSchema.safeParse(body)

  if (!parsed.success) {
    console.error(
      'Google Geocoding API response did not match the expected shape:',
      parsed.error.message
    )
    return { status: 'unavailable', reason: 'malformed_response' }
  }

  const { status, results } = parsed.data

  if (status === 'OK' && results.length > 0) {
    // OK alone isn't enough: partial_match on the top result means part
    // of the input was ignored. This narrows false positives but can't
    // eliminate them, which is why this stays a soft signal.
    if (results[0]?.partial_match === true) {
      return { status: 'not_recognized' }
    }

    return { status: 'recognized' }
  }

  if (status === 'ZERO_RESULTS') {
    return { status: 'not_recognized' }
  }

  // Any other status is a Google-side problem, not a verdict on the address.
  console.error(`Google Geocoding API returned status: ${status}`)
  return { status: 'unavailable', reason: `google_status_${status.toLowerCase()}` }
}