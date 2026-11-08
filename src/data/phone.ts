import {
  getExampleNumber,
  isValidPhoneNumber,
  parsePhoneNumberWithError,
  validatePhoneNumberLength,
} from 'libphonenumber-js'
import type { CountryCode } from 'libphonenumber-js'
import mobileExamples from 'libphonenumber-js/mobile/examples'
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

// True when more typing can't make the number valid: it's already too long
// for the country, or contains characters a phone number never has. The
// checkout shows these errors immediately instead of waiting for a pause.
export function isPhoneClearlyWrong(phone: string, countryCode: string): boolean {
  if (/[^\d\s+\-().]/.test(phone)) {
    return true
  }
  try {
    return validatePhoneNumberLength(phone, countryCode as CountryCode) === 'TOO_LONG'
  } catch {
    return false
  }
}

// Plain language; never exposes library error codes. With the number, says
// why it failed (too short / too long) where the library can tell; both
// forms end with an example for the country.
export function getPhoneValidationErrorMessage(countryCode: string, phone?: string): string {
  const name = getCountryName(countryCode) ?? 'the selected country'
  const example = getPhoneExample(countryCode)
  // Non-breaking spaces keep the example on one line when the message wraps.
  const exampleSuffix = example ? ` For example: ${example.replace(/ /g, '\u00A0')}.` : ''

  let lengthProblem: string | undefined
  if (phone) {
    try {
      lengthProblem = validatePhoneNumberLength(phone, countryCode as CountryCode)
    } catch {
      lengthProblem = undefined
    }
  }

  if (lengthProblem === 'TOO_SHORT') {
    return `This number is too short for ${name}.${exampleSuffix}`
  }
  if (lengthProblem === 'TOO_LONG') {
    return `This number is too long for ${name}.${exampleSuffix}`
  }
  if (phone) {
    return `This isn't a valid ${name} phone number.${exampleSuffix}`
  }
  return `Enter a valid phone number for ${name}.${exampleSuffix}`
}
