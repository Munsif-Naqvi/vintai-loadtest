import { describe, it, expect } from 'vitest'
import { getResellerOrders } from '../queries/get-reseller-orders'

// Mirrors the query chain: from -> select -> in -> order.
function makeSupabase(result: { data: unknown; error: unknown }) {
  const calls: { inColumn?: string; inValues?: string[]; orderColumn?: string; orderOptions?: unknown } = {}
  const supabase = {
    from: () => ({
      select: () => ({
        in: (column: string, values: string[]) => {
          calls.inColumn = column
          calls.inValues = values
          return {
            order: (column: string, options: unknown) => {
              calls.orderColumn = column
              calls.orderOptions = options
              return Promise.resolve(result)
            },
          }
        },
      }),
    }),
  } as any
  return { supabase, calls }
}

describe('getResellerOrders', () => {
  it('orders by created_at descending — newest first', async () => {
    const orders = [
      { id: 'order-2', created_at: '2026-08-20T00:00:00Z' },
      { id: 'order-1', created_at: '2026-08-19T00:00:00Z' },
    ]
    const { supabase, calls } = makeSupabase({ data: orders, error: null })

    const result = await getResellerOrders(supabase)

    expect(calls.orderColumn).toBe('created_at')
    expect(calls.orderOptions).toEqual({ ascending: false })
    expect(result).toEqual(orders)
  })

  it('only includes Paid, Shipped and Completed orders (no Pending or Payment Failed)', async () => {
    const { supabase, calls } = makeSupabase({ data: [], error: null })

    await getResellerOrders(supabase)

    expect(calls.inColumn).toBe('status')
    expect(calls.inValues).toEqual(['Paid', 'Shipped', 'Completed'])
  })

  it('returns an empty array (not a throw) on a query error', async () => {
    const { supabase } = makeSupabase({ data: null, error: { message: 'boom' } })

    const result = await getResellerOrders(supabase)

    expect(result).toEqual([])
  })

  it('returns an empty array for a reseller with genuinely zero orders — the empty-history case', async () => {
    const { supabase } = makeSupabase({ data: [], error: null })

    const result = await getResellerOrders(supabase)

    expect(result).toEqual([])
  })
})
