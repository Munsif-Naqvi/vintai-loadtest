import { describe, it, expect } from 'vitest'
import {
  isPhoneValidForCountry,
  normalizePhoneToE164,
  getPhoneValidationErrorMessage,
  getPhoneExample,
  isPhoneClearlyWrong,
} from '@/data/phone'
import { COUNTRY_CODES } from '@/data/countries'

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
  it('is one brief message with the plain country name, not the ISO code', () => {
    expect(getPhoneValidationErrorMessage('GB')).toBe("This isn't a valid United Kingdom number.")
    expect(getPhoneValidationErrorMessage('FR')).toBe("This isn't a valid France number.")
  })

  it('never explains the reason or gives an example (deliberately discreet)', () => {
    const message = getPhoneValidationErrorMessage('DE')
    expect(message).not.toMatch(/short|long|example|\d/i)
  })

  it('never exposes library-internal terminology (ParseError, numbering-plan jargon)', () => {
    const message = getPhoneValidationErrorMessage('DE')
    expect(message).not.toMatch(/ParseError|NOT_A_NUMBER|numbering/i)
  })

  it('falls back gracefully for an unknown code rather than crashing', () => {
    expect(getPhoneValidationErrorMessage('ZZ')).toBe("This isn't a valid phone number.")
  })
})

describe('the calling code never has to be typed', () => {
  // The selected country supplies the calling code, so the local form,
  // the national form with its trunk 0, and the full international form
  // all validate and save the same E.164 number.
  it.each(['7911 123456', '07911 123456', '+44 7911 123456', '0044 7911 123456'])(
    'GB: "%s" is valid and saves as +447911123456',
    (input) => {
      expect(isPhoneValidForCountry(input, 'GB')).toBe(true)
      expect(normalizePhoneToE164(input, 'GB')).toBe('+447911123456')
    }
  )

  it('NO: works without +47', () => {
    expect(normalizePhoneToE164('412 34 567', 'NO')).toBe('+4741234567')
  })
})

describe('the number must belong to the selected country', () => {
  it.each(['+92 300 1234567', '0092 300 1234567', '+47 412 34 567', '+33 6 12 34 56 78'])(
    'GB selected: a valid foreign number "%s" is rejected and never saved',
    (input) => {
      expect(isPhoneValidForCountry(input, 'GB')).toBe(false)
      expect(normalizePhoneToE164(input, 'GB')).toBeNull()
    }
  )

  it('the same foreign number is accepted when its own country is selected', () => {
    expect(normalizePhoneToE164('+47 412 34 567', 'NO')).toBe('+4741234567')
  })

  it('GB selected: Crown Dependency numbers on +44 (Jersey, Isle of Man) are accepted', () => {
    expect(normalizePhoneToE164('07797 123456', 'GB')).toBe('+447797123456')
    expect(normalizePhoneToE164('+44 7624 123456', 'GB')).toBe('+447624123456')
  })
})

describe('getPhoneExample', () => {
  it("gives a mobile example in the country's local format", () => {
    expect(getPhoneExample('GB')).toBe('07400 123456')
    expect(getPhoneExample('FR')).toBe('06 12 34 56 78')
  })

  it('every supported country has an example, and it validates for that country', () => {
    for (const code of COUNTRY_CODES) {
      const example = getPhoneExample(code)
      expect(example).not.toBeNull()
      expect(isPhoneValidForCountry(example as string, code)).toBe(true)
    }
  })

  it('returns null for an unknown country rather than throwing', () => {
    expect(getPhoneExample('ZZ')).toBeNull()
  })
})

describe('isPhoneClearlyWrong', () => {
  it('is false while a number could still become valid (too short is not clearly wrong)', () => {
    expect(isPhoneClearlyWrong('7', 'GB')).toBe(false)
    expect(isPhoneClearlyWrong('07911 12', 'GB')).toBe(false)
  })

  it('is false for a valid number, in any accepted format', () => {
    expect(isPhoneClearlyWrong('07911 123456', 'GB')).toBe(false)
    expect(isPhoneClearlyWrong('+44 (7911) 123-456', 'GB')).toBe(false)
  })

  it('is true once the number is too long for the country', () => {
    expect(isPhoneClearlyWrong('07911 1234567890', 'GB')).toBe(true)
  })

  it("is true as soon as another country's calling code is complete", () => {
    expect(isPhoneClearlyWrong('+47', 'GB')).toBe(true)
    expect(isPhoneClearlyWrong('+92 3', 'GB')).toBe(true)
    expect(isPhoneClearlyWrong('0092', 'GB')).toBe(true)
  })

  it('is false while the calling code is incomplete or matches the country', () => {
    expect(isPhoneClearlyWrong('+4', 'GB')).toBe(false)
    expect(isPhoneClearlyWrong('+44 79', 'GB')).toBe(false)
    expect(isPhoneClearlyWrong('0044 79', 'GB')).toBe(false)
  })

  it('is true for characters a phone number never contains', () => {
    expect(isPhoneClearlyWrong('0791a', 'GB')).toBe(true)
    expect(isPhoneClearlyWrong('07911#123', 'GB')).toBe(true)
  })

  it('does not throw for an unknown country', () => {
    expect(() => isPhoneClearlyWrong('123', 'ZZ')).not.toThrow()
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