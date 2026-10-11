import { isValidPhoneNumber, parsePhoneNumberWithError } from 'libphonenumber-js'
import type { CountryCode } from 'libphonenumber-js'
import { getCountryName } from '../data/countries'

// libphonenumber-js is the only source of phone rules. Shared by
// shipping.ts (authoritative) and CheckoutFlow (instant feedback) so both
// run the same check.

// Callers must have validated countryCode against COUNTRY_CODES, all of
// which have libphonenumber-js metadata, so the cast is safe.
export function isPhoneValidForCountry(phone: string, countryCode: string): boolean {
  try {
    return isValidPhoneNumber(phone, countryCode as CountryCode)
  } catch {
    return false
  }
}

// null means invalid: never fall back to the raw number.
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

// Plain language; never exposes library error codes.
export function getPhoneValidationErrorMessage(countryCode: string): string {
  const name = getCountryName(countryCode) ?? 'the selected country'
  return `Enter a valid phone number for ${name}.`
}