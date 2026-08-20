import { z } from 'zod'

// Server-only. GOOGLE_MAPS_API_KEY must never be prefixed NEXT_PUBLIC_
// and must never be imported by a Client Component — matches the
// existing rule for STRIPE_SECRET_KEY, CLOUDFLARE_API_TOKEN, and
// SUPABASE_SERVICE_ROLE_KEY in this project (see lib/stripe/client.ts).
// This module makes the actual HTTP call itself, rather than scattering
// fetch() calls through checkout logic — the one thing every caller
// needs is recognizeAddress(); nothing else here is exported.

const GEOCODE_ENDPOINT = 'https://maps.googleapis.com/maps/api/geocode/json'

// Google's own request timeout can be generous; ours can't be, since
// this call sits in the middle of a buyer's checkout. 5s is a deliberate
// ceiling, not a tuned value — fetch() has no default timeout at all, so
// without this an unresponsive Google endpoint would hang the request
// indefinitely, defeating the fail-open design below (the error handling
// is only reachable once the request actually settles one way or
// another).
const REQUEST_TIMEOUT_MS = 5000

export interface AddressToRecognize {
  address: string
  addressLine2: string | null
  city: string
  state: string | null
  postalCode: string | null
  // Both the display name (folded into the free-text address string
  // below) AND the ISO 3166-1 alpha-2 code (used via Google's
  // `components=country:XX` restriction parameter) are provided —
  // Google's documented, more precise way to disambiguate international
  // addresses (e.g. "Paris" resolving to Paris, France rather than
  // Paris, Texas) once real country data is available, rather than
  // relying on free-text alone.
  country: string
  countryCode: string
}

// Deliberately minimal outcome shape. 'recognized'/'not_recognized' are
// the only two states that should ever affect checkout — see the split
// below for why every infrastructure-level failure collapses into
// 'unavailable' instead of 'not_recognized'. 'reason' exists only for
// logging/observability, never shown to the buyer or used for any
// decision beyond "this wasn't a real answer either way."
export type AddressRecognitionOutcome =
  | { status: 'recognized' }
  | { status: 'not_recognized' }
  | { status: 'unavailable'; reason: string }

// Three fields this application actually needs from Google's response —
// not two anymore. Deliberately still not modeling the rest of the real
// response shape (formatted_address, geometry, address_components,
// place_id, etc.) — extracting fields "just in case" is exactly what
// requirement #11 (don't trust/extract more than needed) warns against.
// partial_match was added after real testing surfaced a genuine gap:
// Google can return status: 'OK' while having silently ignored large
// parts of the submitted address (e.g. a garbage street/city, matched
// only via a real postal code + country) — status/results.length alone
// cannot distinguish that from a real, fully-matched address.
// partial_match is Google's own documented signal for exactly this:
// "the geocoder did not return an exact match... though it was able to
// match part of the requested address." .passthrough() on each result
// so a real Google response (which has many more fields than this)
// isn't rejected by this schema — only partial_match is ever read from
// it, everything else genuinely stays unextracted.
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

// The single entry point this module exposes. Assembles the address from
// already-Zod-validated components (this function does no format
// validation of its own — that remains shippingSchema's job entirely;
// this is a recognition layer on top of already-valid input, not a
// replacement for it), calls Google's Geocoding API, and returns one of
// three outcomes.
//
// Fail-open vs fail-closed (see the accompanying report for the full
// reasoning): a genuine 'ZERO_RESULTS' from Google is the only case that
// produces 'not_recognized'. A missing API key, network failure, non-OK
// HTTP status, malformed/non-JSON response, or any other Google status
// (OVER_QUERY_LIMIT, REQUEST_DENIED, INVALID_REQUEST, UNKNOWN_ERROR) all
// produce 'unavailable' — meaning the caller should proceed with
// checkout rather than block a real buyer because of a third-party
// service problem that has nothing to do with whether their address is
// real.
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

  // Never trust the response shape blindly — validated before anything
  // is read from it, matching requirement #11 exactly.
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
    // Found and fixed via real testing (2026-08-23): status === 'OK'
    // alone is not sufficient. Google can return OK while having
    // silently ignored large parts of the submitted address — e.g.
    // garbage text for street/city, matched only via a real postal code
    // + country. results[0].partial_match is Google's own signal for
    // exactly this: some part of the input wasn't actually matched.
    // Checking only the top result — Google orders results by
    // relevance, so this is the standard, sane thing to check, not an
    // arbitrary choice among several.
    //
    // Honest limitation: this narrows the false-positive gap
    // considerably but doesn't close it perfectly — Google's own
    // matching heuristics aren't fully documented, and a sufficiently
    // "plausible-looking" fabricated address could still occasionally
    // pass. That's an inherent limit of using a geocoding API as a
    // recognition signal at all, not something fixable by extracting
    // more fields here — and it's also why this remains a soft,
    // non-blocking signal for the supplier rather than a gate, per the
    // 2026-08-22 design decision.
    if (results[0]?.partial_match === true) {
      return { status: 'not_recognized' }
    }

    return { status: 'recognized' }
  }

  if (status === 'ZERO_RESULTS') {
    return { status: 'not_recognized' }
  }

  // OVER_QUERY_LIMIT, REQUEST_DENIED, INVALID_REQUEST, UNKNOWN_ERROR, or
  // any other/unexpected status string — all Google-side service
  // conditions, not a statement about the address itself.
  console.error(`Google Geocoding API returned status: ${status}`)
  return { status: 'unavailable', reason: `google_status_${status.toLowerCase()}` }
}