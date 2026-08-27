import { describe, it, expect } from 'vitest'
import { getCurrentMonthRange } from '../hooks/month-range'

describe('getCurrentMonthRange', () => {
  it('produces a start at the first instant of the month and an end at the first instant of the next month', () => {
    const range = getCurrentMonthRange(new Date(Date.UTC(2026, 7, 15, 10, 30)))

    expect(range.start.toISOString()).toBe('2026-08-01T00:00:00.000Z')
    expect(range.end.toISOString()).toBe('2026-09-01T00:00:00.000Z')
  })

  it('produces the exact label format from the spec: "August 2026"', () => {
    const range = getCurrentMonthRange(new Date(Date.UTC(2026, 7, 15)))
    expect(range.label).toBe('August 2026')
  })

  it("the spec's own worked example: an order on Aug 31 falls within [start, end) — Aug 31 23:59:59 is included, Sep 1 00:00:00 is not", () => {
    const range = getCurrentMonthRange(new Date(Date.UTC(2026, 7, 15)))

    const aug31Late = new Date(Date.UTC(2026, 7, 31, 23, 59, 59))
    const sep1Exact = new Date(Date.UTC(2026, 8, 1, 0, 0, 0))

    expect(aug31Late >= range.start && aug31Late < range.end).toBe(true)
    expect(sep1Exact >= range.start && sep1Exact < range.end).toBe(false)
  })

  it('correctly rolls over December to January of the next year', () => {
    const range = getCurrentMonthRange(new Date(Date.UTC(2026, 11, 15)))

    expect(range.start.toISOString()).toBe('2026-12-01T00:00:00.000Z')
    expect(range.end.toISOString()).toBe('2027-01-01T00:00:00.000Z')
    expect(range.label).toBe('December 2026')
  })

  it('defaults to the real current date when no reference date is provided', () => {
    const range = getCurrentMonthRange()
    const now = new Date()
    expect(range.start.getUTCFullYear()).toBe(now.getUTCFullYear())
    expect(range.start.getUTCMonth()).toBe(now.getUTCMonth())
  })
})