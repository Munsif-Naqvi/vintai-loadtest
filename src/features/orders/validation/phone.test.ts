import { describe, it, expect } from 'vitest'
import {
  isPhoneValidForCountry,
  normalizePhoneToE164,
  getPhoneValidationErrorMessage,
} from '@/data/phone'

describe('isPhoneValidForCountry — valid examples', () => {
  it('United Kingdom + valid UK number', () => {
    expect(isPhoneValidForCountry('07911 123456', 'GB')).toBe(true)
  })

  it('France + valid French number', () => {
    expect(isPhoneValidForCountry('06 12 34 56 78', 'FR')).toBe(true)
  })

  it('Germany + valid German number', () => {
    expect(isPhoneValidForCountry('0151 12345678', 'DE')).toBe(true)
  })

  it('Ireland + valid Irish number', () => {
    expect(isPhoneValidForCountry('085 123 4567', 'IE')).toBe(true)
  })

  it('Spain + valid Spanish number', () => {
    expect(isPhoneValidForCountry('612 34 56 78', 'ES')).toBe(true)
  })
})

describe('isPhoneValidForCountry — invalid examples', () => {
  it('UK selected + clearly invalid UK number', () => {
    expect(isPhoneValidForCountry('123', 'GB')).toBe(false)
  })

  it('France selected + clearly invalid French number', () => {
    expect(isPhoneValidForCountry('123', 'FR')).toBe(false)
  })

  it('a UK number while France is selected — structurally invalid for FR', () => {
    expect(isPhoneValidForCountry('07911 123456', 'FR')).toBe(false)
  })

  it('empty phone number', () => {
    expect(isPhoneValidForCountry('', 'GB')).toBe(false)
  })

  it('malformed phone number (no digits at all)', () => {
    expect(isPhoneValidForCountry('not a phone number!!', 'GB')).toBe(false)
  })

  it('does not throw for an unsupported/garbage country code — fails closed', () => {
    expect(() => isPhoneValidForCountry('07911123456', 'ZZ')).not.toThrow()
    expect(isPhoneValidForCountry('07911123456', 'ZZ')).toBe(false)
  })
})

describe('normalizePhoneToE164', () => {
  it('normalizes a valid UK number to E.164', () => {
    expect(normalizePhoneToE164('07911 123456', 'GB')).toBe('+447911123456')
  })

  it('normalizes a valid French number to E.164', () => {
    expect(normalizePhoneToE164('06 12 34 56 78', 'FR')).toBe('+33612345678')
  })

  it('returns null (never a raw/unnormalized fallback) for an invalid number', () => {
    expect(normalizePhoneToE164('123', 'GB')).toBeNull()
  })

  it('returns null for a UK number under FR (structurally invalid for that country)', () => {
    expect(normalizePhoneToE164('07911 123456', 'FR')).toBeNull()
  })

  it('never throws on malformed input', () => {
    expect(() => normalizePhoneToE164('!!!', 'GB')).not.toThrow()
    expect(normalizePhoneToE164('!!!', 'GB')).toBeNull()
  })
})

describe('getPhoneValidationErrorMessage', () => {
  it('uses the plain country name, not the ISO code or library internals', () => {
    expect(getPhoneValidationErrorMessage('GB')).toBe(
      'Enter a valid phone number for United Kingdom.'
    )
    expect(getPhoneValidationErrorMessage('FR')).toBe('Enter a valid phone number for France.')
  })

  it('never exposes library-internal terminology (ParseError, numbering-plan jargon)', () => {
    const message = getPhoneValidationErrorMessage('DE')
    expect(message).not.toMatch(/ParseError|NOT_A_NUMBER|numbering/i)
  })

  it('falls back gracefully for an unknown code rather than crashing', () => {
    expect(() => getPhoneValidationErrorMessage('ZZ')).not.toThrow()
  })
})

describe('all 43 supported countries — real numbers, real validation, no custom regex table', () => {
  // Every example below was independently verified against the real
  // library before being included here — not guessed at.
  const realExamples: Record<string, string> = {
    AT: '0664 1234567',
    BY: '(29) 111-22-33',
    BE: '0470 12 34 56',
    BA: '061 123 456',
    BG: '087 123 4567',
    HR: '091 123 4567',
    CY: '96 123456',
    CZ: '601 123 456',
    DK: '20 12 34 56',
    EE: '5123 4567',
    FI: '050 1234567',
    FR: '06 12 34 56 78',
    GE: '555 12 34 56',
    DE: '0151 12345678',
    GR: '691 234 5678',
    HU: '06 20 123 4567',
    IS: '611 1234',
    IE: '085 123 4567',
    IT: '340 1234567',
    LV: '21 234 567',
    LI: '660 123456',
    LT: '600 12345',
    LU: '628 123 456',
    MT: '9696 1234',
    MD: '060 123456',
    MC: '06 12 34 56 78',
    ME: '067 123 456',
    NL: '06 12345678',
    MK: '070 123 456',
    NO: '406 12 345',
    PL: '512 345 678',
    PT: '912 345 678',
    RO: '0712 034 567',
    RU: '912 345-67-89',
    RS: '060 1234567',
    SK: '0912 123 456',
    SI: '031 234 567',
    ES: '612 34 56 78',
    SE: '070-123 45 67',
    CH: '078 123 45 67',
    TR: '0501 234 56 78',
    UA: '050 123 4567',
    GB: '07911 123456',
  }

  for (const [code, example] of Object.entries(realExamples)) {
    it(`${code}: a real, correctly-shaped number validates and normalizes to E.164`, () => {
      const isValid = isPhoneValidForCountry(example, code)
      const normalized = normalizePhoneToE164(example, code)
      expect(isValid).toBe(true)
      expect(normalized).not.toBeNull()
      expect(normalized).toMatch(/^\+\d+$/)
    })
  }
})