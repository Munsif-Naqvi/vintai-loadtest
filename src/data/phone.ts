import {
  AsYouType,
  getCountryCallingCode,
  getExampleNumber,
  parsePhoneNumberWithError,
  validatePhoneNumberLength,
} from 'libphonenumber-js'
import type { CountryCode, PhoneNumber } from 'libphonenumber-js'
import mobileExamples from 'libphonenumber-js/mobile/examples'
import { getCountryName } from '../data/countries'

// libphonenumber-js is the only source of phone rules. Shared by
// shipping.ts (authoritative) and CheckoutFlow (instant feedback) so both
// run the same check.

// The number must belong to the selected country: a valid number from
// another country (e.g. "+92 300 1234567" with the UK selected) is
// rejected. Matching is by calling code, so Jersey, Guernsey and Isle of
// Man numbers (+44) are accepted for the UK; no two supported countries
// share a calling code.
//
// Callers must have validated countryCode against COUNTRY_CODES, all of
// which have libphonenumber-js metadata, so the cast is safe.
function parseForCountry(phone: string, countryCode: string): PhoneNumber | null {
  try {
    const parsed = parsePhoneNumberWithError(phone, countryCode as CountryCode)
    const sameCountry =
      parsed.countryCallingCode === getCountryCallingCode(countryCode as CountryCode)
    return parsed.isValid() && sameCountry ? parsed : null
  } catch {
    return null
  }
}

export function isPhoneValidForCountry(phone: string, countryCode: string): boolean {
  return parseForCountry(phone, countryCode) !== null
}

// null means invalid: never fall back to the raw number.
export function normalizePhoneToE164(phone: string, countryCode: string): string | null {
  return parseForCountry(phone, countryCode)?.format('E.164') ?? null
}

// A mobile number for the country, written the way it's dialled locally
// (e.g. "07400 123456" for GB). Shown as the placeholder and in errors so
// people can see the expected shape. null if the library has no example.
export function getPhoneExample(countryCode: string): string | null {
  try {
    return getExampleNumber(countryCode as CountryCode, mobileExamples)?.formatNational() ?? null
  } catch {
    return null
  }
}

// True when more typing can't make the number valid: it contains
// characters a phone number never has, it starts with another country's
// calling code (known as soon as the code is complete, e.g. "+47" with the
// UK selected), or it's already too long. The checkout shows these errors
// immediately instead of waiting for a pause.
export function isPhoneClearlyWrong(phone: string, countryCode: string): boolean {
  if (/[^\d\s+\-().]/.test(phone)) {
    return true
  }
  try {
    const typed = new AsYouType(countryCode as CountryCode)
    typed.input(phone)
    const callingCode = typed.getCallingCode()
    if (callingCode && callingCode !== getCountryCallingCode(countryCode as CountryCode)) {
      return true
    }
    return validatePhoneNumberLength(phone, countryCode as CountryCode) === 'TOO_LONG'
  } catch {
    return false
  }
}

// Deliberately brief: one message for every failure, with no reason or
// example (the field's placeholder shows the format). Never exposes
// library error codes.
export function getPhoneValidationErrorMessage(countryCode: string): string {
  const name = getCountryName(countryCode)
  return name ? `This isn't a valid ${name} number.` : "This isn't a valid phone number."
}
