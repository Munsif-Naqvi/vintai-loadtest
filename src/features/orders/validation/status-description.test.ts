import { describe, it, expect } from 'vitest'
import { getOrderStatusDescription } from '../status-description'
import type { OrderStatus } from '../types'

const ALL_LOCKED_STATES: OrderStatus[] = [
  'Pending',
  'Paid',
  'Fulfilled',
  'Completed',
  'Payment Failed',
]

describe('getOrderStatusDescription — all five locked states render correctly', () => {
  it.each(ALL_LOCKED_STATES)('returns a non-empty description for %s', (status) => {
    const description = getOrderStatusDescription(status)
    expect(typeof description).toBe('string')
    expect(description.length).toBeGreaterThan(0)
  })

  it('every state gets a distinct description — no two states are described identically', () => {
    const descriptions = ALL_LOCKED_STATES.map(getOrderStatusDescription)
    expect(new Set(descriptions).size).toBe(ALL_LOCKED_STATES.length)
  })

  it('Pending is described as in-progress, not as a final state', () => {
    expect(getOrderStatusDescription('Pending')).toContain('processed')
  })

  it('Paid is described as awaiting supplier action', () => {
    expect(getOrderStatusDescription('Paid')).toContain('supplier')
  })

  it('Fulfilled is described as shipped', () => {
    expect(getOrderStatusDescription('Fulfilled')).toContain('shipped')
  })

  it('Payment Failed is clearly described as unsuccessful', () => {
    expect(getOrderStatusDescription('Payment Failed')).toContain('did not succeed')
  })
})