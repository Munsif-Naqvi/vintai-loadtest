import { describe, it, expect } from 'vitest'
import { COUNTRIES, COUNTRY_CODES, getCountryName } from '@/data/countries'

describe('countries data', () => {
  it('includes the UK, using a proper ISO code (not hard-coded as the only option)', () => {
    const uk = COUNTRIES.find((c) => c.code === 'GB')
    expect(uk).toEqual({ name: 'United Kingdom', code: 'GB' })
  })

  it('includes other supported countries beyond the UK', () => {
    expect(COUNTRIES.some((c) => c.code === 'US')).toBe(true)
    expect(COUNTRIES.some((c) => c.code === 'DE')).toBe(true)
    expect(COUNTRIES.some((c) => c.code === 'PK')).toBe(true)
  })

  it('every entry has a unique, non-empty ISO code', () => {
    const codes = COUNTRIES.map((c) => c.code)
    expect(new Set(codes).size).toBe(codes.length)
    expect(codes.every((code) => /^[A-Z]{2}$/.test(code))).toBe(true)
  })

  it('COUNTRY_CODES contains every code from COUNTRIES', () => {
    expect(COUNTRY_CODES.size).toBe(COUNTRIES.length)
    expect(COUNTRY_CODES.has('GB')).toBe(true)
  })

  it('getCountryName resolves a known code to its display name', () => {
    expect(getCountryName('GB')).toBe('United Kingdom')
  })

  it('getCountryName returns undefined for an unknown code', () => {
    expect(getCountryName('XX')).toBeUndefined()
  })
})