import { describe, it, expect } from 'vitest'
import { getListingFlag, NEW_LISTING_DAYS } from './listing-flag'
import { formatPricePerPiece } from '@/lib/currency'

const NOW = Date.parse('2026-10-16T12:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const listing = (patch: Partial<{ status: string; available_quantity: number; created_at: string }> = {}) => ({
  status: 'Published',
  available_quantity: 3,
  created_at: new Date(NOW - 30 * DAY).toISOString(),
  ...patch,
})

describe('getListingFlag: one flag per card, first match wins', () => {
  it('no flag for an ordinary, older, in-stock listing', () => {
    expect(getListingFlag(listing(), { nowMs: NOW })).toBeNull()
  })

  it(`new: created within the last ${NEW_LISTING_DAYS} days`, () => {
    expect(getListingFlag(listing({ created_at: new Date(NOW - 2 * DAY).toISOString() }), { nowMs: NOW })).toBe('new')
    expect(getListingFlag(listing({ created_at: new Date(NOW - NEW_LISTING_DAYS * DAY - 1).toISOString() }), { nowMs: NOW })).toBeNull()
  })

  it('a future or unparseable created_at is never "new"', () => {
    expect(getListingFlag(listing({ created_at: new Date(NOW + DAY).toISOString() }), { nowMs: NOW })).toBeNull()
    expect(getListingFlag(listing({ created_at: 'not a date' }), { nowMs: NOW })).toBeNull()
  })

  it('order: live > sold out > last one > new', () => {
    const fresh = new Date(NOW - DAY).toISOString()
    expect(getListingFlag(listing({ created_at: fresh, available_quantity: 1 }), { nowMs: NOW })).toBe('last_one')
    expect(getListingFlag(listing({ created_at: fresh, status: 'OutOfStock', available_quantity: 0 }), { nowMs: NOW })).toBe('sold_out')
    expect(getListingFlag(listing({ status: 'OutOfStock', available_quantity: 0 }), { nowMs: NOW, isLive: true })).toBe('live')
  })
})

describe('formatPricePerPiece', () => {
  it('spreads the bale price over its pieces, in GBP', () => {
    expect(formatPricePerPiece(420, 40)).toBe('£10.50')
    expect(formatPricePerPiece(100, 3)).toBe('£33.33')
  })

  it('returns null when pieces per bale is not a positive number', () => {
    expect(formatPricePerPiece(420, 0)).toBeNull()
    expect(formatPricePerPiece(420, Number.NaN)).toBeNull()
  })
})
