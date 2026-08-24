import { isValidPhoneNumber, parsePhoneNumberWithError } from 'libphonenumber-js'
import type { CountryCode } from 'libphonenumber-js'
import { getCountryName } from '../data/countries'

// libphonenumber-js is the sole source for calling codes, numbering-plan
// structure, and validity — no custom regex table, per this milestone's
// explicit instruction. This module exists so the exact same check runs
// on both sides: shipping.ts (server, authoritative) and CheckoutFlow
// (client, immediate feedback only). Neither side re-implements the
// logic independently.

// countryCode is typed as `string` at the boundary (it comes from form
// state / already-Zod-validated input, not literally typed as
// CountryCode) — the cast to CountryCode is safe specifically because
// every caller is expected to have already confirmed countryCode is one
// of COUNTRY_CODES (the 43-country supported list) before calling this,
// and every one of those 43 codes was individually confirmed against
// libphonenumber-js's real metadata before being included in that list.
export function isPhoneValidForCountry(phone: string, countryCode: string): boolean {
  try {
    return isValidPhoneNumber(phone, countryCode as CountryCode)
  } catch {
    return false
  }
}

// Returns null on any invalid input — callers must treat null as "do
// not proceed," never fall back to the raw, unnormalized phone string.
export function normalizePhoneToE164(phone: string, countryCode: string): string | null {
  try {
    const parsed = parsePhoneNumberWithError(phone, countryCode as CountryCode)
    if (!parsed.isValid()) {
      return null
    }
    return parsed.format('E.164')
  } catch {
    return null
  }
}

// Plain-language only — never exposes library internals (ParseError
// codes, numbering-plan terminology) to the reseller, per this
// milestone's explicit requirement.
export function getPhoneValidationErrorMessage(countryCode: string): string {
  const name = getCountryName(countryCode) ?? 'the selected country'
  return `Enter a valid phone number for ${name}.`
}