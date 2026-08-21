import { describe, it, expect } from 'vitest'
import { getResellerOrders } from '../queries/get-reseller-orders'

describe('getResellerOrders', () => {
  it('orders by created_at descending — newest first', async () => {
    const orders = [
      { id: 'order-2', created_at: '2026-08-20T00:00:00Z' },
      { id: 'order-1', created_at: '2026-08-19T00:00:00Z' },
    ]
    let capturedColumn: string | undefined
    let capturedOptions: { ascending: boolean } | undefined
    const supabase = {
      from: () => ({
        select: () => ({
          order: (column: string, options: { ascending: boolean }) => {
            capturedColumn = column
            capturedOptions = options
            return Promise.resolve({ data: orders, error: null })
          },
        }),
      }),
    } as any

    const result = await getResellerOrders(supabase)

    expect(capturedColumn).toBe('created_at')
    expect(capturedOptions).toEqual({ ascending: false })
    expect(result).toEqual(orders)
  })

  it('returns an empty array (not a throw) on a query error', async () => {
    const supabase = {
      from: () => ({
        select: () => ({ order: () => Promise.resolve({ data: null, error: { message: 'boom' } }) }),
      }),
    } as any

    const result = await getResellerOrders(supabase)

    expect(result).toEqual([])
  })

  it('returns an empty array for a reseller with genuinely zero orders — the empty-history case', async () => {
    const supabase = {
      from: () => ({ select: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }),
    } as any

    const result = await getResellerOrders(supabase)

    expect(result).toEqual([])
  })
})