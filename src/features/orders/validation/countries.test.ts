import { describe, it, expect } from 'vitest'
import { COUNTRIES, COUNTRY_CODES, getCountryName } from '@/data/countries'

// Rewritten (2026-08-30, phone validation milestone) — the previous
// version of this file asserted the old 154-country global list (e.g.
// checking for 'US' and 'PK'), which no longer matches this file's
// actual contents after the narrowing to the 43-country European list
// this milestone's spec provided. Left in place, the old assertions
// would fail outright against the real current data, not just be
// stale/uninformative.
describe('countries data', () => {
  it('includes the UK, using a proper ISO code', () => {
    const uk = COUNTRIES.find((c) => c.code === 'GB')
    expect(uk).toEqual({ name: 'United Kingdom', code: 'GB' })
  })

  it('contains exactly the 43 countries this milestone specifies, no more, no fewer', () => {
    expect(COUNTRIES).toHaveLength(43)
  })

  it('includes a representative spread of the supported list', () => {
    for (const code of ['FR', 'DE', 'IE', 'ES', 'GB', 'RU', 'TR', 'GE', 'MC']) {
      expect(COUNTRIES.some((c) => c.code === code)).toBe(true)
    }
  })

  it("does NOT include countries outside this milestone's specified list (e.g. the old global list's US, PK)", () => {
    expect(COUNTRIES.some((c) => c.code === 'US')).toBe(false)
    expect(COUNTRIES.some((c) => c.code === 'PK')).toBe(false)
  })

  it("does not list Scotland separately — GB covers it, per this milestone's explicit instruction", () => {
    expect(COUNTRIES.some((c) => c.name.toLowerCase().includes('scotland'))).toBe(false)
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

  it('getCountryName returns undefined for an unknown/unsupported code', () => {
    expect(getCountryName('US')).toBeUndefined()
    expect(getCountryName('XX')).toBeUndefined()
  })
})