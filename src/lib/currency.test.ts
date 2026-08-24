import { describe, it, expect } from 'vitest'
import { formatPrice, toStripeAmount, STRIPE_CURRENCY, CURRENCY_DISPLAY_CODE } from './currency'

describe('currency constants', () => {
  it('STRIPE_CURRENCY is the exact lowercase code Stripe expects for GBP', () => {
    expect(STRIPE_CURRENCY).toBe('gbp')
  })

  it('CURRENCY_DISPLAY_CODE is the ISO 4217 GBP code', () => {
    expect(CURRENCY_DISPLAY_CODE).toBe('GBP')
  })

  it('is no longer USD anywhere', () => {
    expect(STRIPE_CURRENCY).not.toBe('usd')
    expect(CURRENCY_DISPLAY_CODE).not.toBe('USD')
  })
})

describe('formatPrice', () => {
  it('formats a whole-pound amount with the £ symbol and two decimal places', () => {
    expect(formatPrice(250)).toBe('£250.00')
  })

  it('formats an amount with pence correctly', () => {
    expect(formatPrice(19.99)).toBe('£19.99')
  })

  it('formats zero correctly', () => {
    expect(formatPrice(0)).toBe('£0.00')
  })

  it('formats a large amount with a thousands separator, per en-GB convention', () => {
    expect(formatPrice(1250)).toBe('£1,250.00')
  })

  it('never renders a dollar sign', () => {
    expect(formatPrice(100)).not.toContain('$')
  })

  it('rounds a sub-penny amount to two decimal places', () => {
    expect(formatPrice(9999.999)).toBe('£10,000.00')
  })
})

describe('toStripeAmount', () => {
  it('converts a whole-pound amount to pence', () => {
    expect(toStripeAmount(250)).toBe(25000)
  })

  it('converts an amount with pence correctly', () => {
    expect(toStripeAmount(19.99)).toBe(1999)
  })

  it('converts zero correctly', () => {
    expect(toStripeAmount(0)).toBe(0)
  })

  it('rounds floating-point imprecision correctly (a known JS gotcha: 0.1 + 0.2 style errors)', () => {
    expect(toStripeAmount(19.99)).toBe(1999)
    expect(Number.isInteger(toStripeAmount(19.99))).toBe(true)
  })

  it('always returns an integer, as Stripe requires for the amount field', () => {
    expect(Number.isInteger(toStripeAmount(123.456))).toBe(true)
  })
})