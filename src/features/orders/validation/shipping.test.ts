import { describe, it, expect } from 'vitest'
import { shippingSchema } from './shipping'

const VALID_UK = {
  recipientName: 'Jane Reseller',
  phone: '07911 123456',
  addressLine1: '10 Downing Street',
  addressLine2: null,
  city: 'London',
  state: null,
  postalCode: 'SW1A 2AA',
  country: 'GB',
}

describe('shippingSchema — country-aware phone validation', () => {
  it('accepts a valid UK number under GB and normalizes it to E.164 in the parsed output', () => {
    const result = shippingSchema.safeParse(VALID_UK)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.phone).toBe('+447911123456')
    }
  })

  it('accepts a valid French number under FR', () => {
    const result = shippingSchema.safeParse({
      ...VALID_UK,
      country: 'FR',
      phone: '06 12 34 56 78',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.phone).toBe('+33612345678')
    }
  })

  it('rejects a clearly invalid UK number', () => {
    const result = shippingSchema.safeParse({ ...VALID_UK, phone: '123' })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].message).toBe(
        "This isn't a valid United Kingdom number."
      )
      expect(result.error.issues[0].path).toEqual(['phone'])
    }
  })

  it('rejects a UK-shaped number when France is the selected country', () => {
    const result = shippingSchema.safeParse({
      ...VALID_UK,
      country: 'FR',
      phone: '07911 123456',
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].message).toBe(
        "This isn't a valid France number."
      )
    }
  })

  it('rejects a valid foreign number when it does not belong to the selected country', () => {
    const result = shippingSchema.safeParse({ ...VALID_UK, phone: '+92 300 1234567' })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['phone'])
      expect(result.error.issues[0].message).toBe("This isn't a valid United Kingdom number.")
    }
  })

  it('rejects an empty phone number with the plain "required" message, not a country-specific one', () => {
    const result = shippingSchema.safeParse({ ...VALID_UK, phone: '' })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('Phone number is required.')
    }
  })

  it('rejects a malformed phone number', () => {
    const result = shippingSchema.safeParse({ ...VALID_UK, phone: 'not a phone number at all!!' })
    expect(result.success).toBe(false)
  })

  it('never validates phone against an invalid country — the country check runs first, so an invalid country is reported instead of a phone message', () => {
    const result = shippingSchema.safeParse({ ...VALID_UK, country: 'ZZ', phone: '123' })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.message === 'Select a valid country.')).toBe(
        true
      )
    }
  })

  it('the returned phone is genuinely E.164 (starts with +, digits only after that)', () => {
    const result = shippingSchema.safeParse(VALID_UK)
    if (result.success) {
      expect(result.data.phone).toMatch(/^\+\d+$/)
    }
  })
})

describe('shippingSchema — unaffected by the phone changes (regression)', () => {
  it('still requires postcode', () => {
    const result = shippingSchema.safeParse({ ...VALID_UK, postalCode: '' })
    expect(result.success).toBe(false)
  })

  it('still allows address line 2 to be optional', () => {
    const result = shippingSchema.safeParse({ ...VALID_UK, addressLine2: undefined })
    expect(result.success).toBe(true)
  })

  it('still allows state/region to be optional', () => {
    const result = shippingSchema.safeParse({ ...VALID_UK, state: null })
    expect(result.success).toBe(true)
  })
})