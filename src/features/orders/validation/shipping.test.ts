import { describe, it, expect } from 'vitest'
import { shippingSchema } from './shipping'

const VALID = {
  recipientName: 'Jane Reseller',
  phone: '+44 20 7946 0958',
  addressLine1: '10 Downing Street',
  addressLine2: null,
  city: 'London',
  state: null,
  postalCode: 'SW1A 2AA',
  country: 'GB',
}

describe('shippingSchema — revised (postcode required, address line 2, ISO country validation)', () => {
  it('accepts a fully valid address', () => {
    expect(shippingSchema.safeParse(VALID).success).toBe(true)
  })

  it('postalCode is now REQUIRED (previously nullable) — rejects when missing', () => {
    const result = shippingSchema.safeParse({ ...VALID, postalCode: '' })
    expect(result.success).toBe(false)
  })

  it('addressLine1 is required', () => {
    const result = shippingSchema.safeParse({ ...VALID, addressLine1: '' })
    expect(result.success).toBe(false)
  })

  it('addressLine2 remains optional — accepted when provided', () => {
    const result = shippingSchema.safeParse({ ...VALID, addressLine2: 'Flat 2' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.addressLine2).toBe('Flat 2')
    }
  })

  it('addressLine2 remains optional — omitted/null is fine, transforms to null', () => {
    const result = shippingSchema.safeParse({ ...VALID, addressLine2: undefined })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.addressLine2).toBeNull()
    }
  })

  it('state/region remains optional (unlike postcode) — international flexibility preserved', () => {
    const result = shippingSchema.safeParse({ ...VALID, state: null })
    expect(result.success).toBe(true)
  })

  it('rejects a country that is not a real ISO code from the known list', () => {
    const result = shippingSchema.safeParse({ ...VALID, country: 'ZZZZZ not a real country' })
    expect(result.success).toBe(false)
  })

  it('accepts any valid ISO code from the list, not just GB', () => {
    expect(shippingSchema.safeParse({ ...VALID, country: 'US' }).success).toBe(true)
    expect(shippingSchema.safeParse({ ...VALID, country: 'DE' }).success).toBe(true)
    expect(shippingSchema.safeParse({ ...VALID, country: 'PK' }).success).toBe(true)
  })

  it('rejects a phone number that does not look like a phone number at all', () => {
    const result = shippingSchema.safeParse({ ...VALID, phone: 'not a phone number!!' })
    expect(result.success).toBe(false)
  })

  it('accepts international phone formats (permissive, not tied to one country)', () => {
    expect(shippingSchema.safeParse({ ...VALID, phone: '+92 300 1234567' }).success).toBe(true)
    expect(shippingSchema.safeParse({ ...VALID, phone: '(555) 123-4567' }).success).toBe(true)
  })
})