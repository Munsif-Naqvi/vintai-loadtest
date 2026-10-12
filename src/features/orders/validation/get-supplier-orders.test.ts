import { describe, it, expect } from 'vitest'
import { getSupplierOrders } from '../queries/get-supplier-orders'

// Mirrors the query chain: from -> select -> in -> order.
function makeSupabase(result: { data: unknown; error: unknown }) {
  const calls: { columns?: string; inColumn?: string; inValues?: string[] } = {}
  const supabase = {
    from: () => ({
      select: (columns: string) => {
        calls.columns = columns
        return {
          in: (column: string, values: string[]) => {
            calls.inColumn = column
            calls.inValues = values
            return { order: () => Promise.resolve(result) }
          },
        }
      },
    }),
  } as any
  return { supabase, calls }
}

describe('getSupplierOrders — with joined buyer display_name', () => {
  it('flattens the joined buyer.display_name onto each order as buyer_display_name', async () => {
    const rows = [
      { id: 'order-1', status: 'Paid', buyer: { display_name: 'Jane Reseller' } },
      { id: 'order-2', status: 'Paid', buyer: { display_name: null } },
    ]
    const { supabase, calls } = makeSupabase({ data: rows, error: null })

    const result = await getSupplierOrders(supabase)

    expect(calls.columns).toContain('buyer:users(display_name)')
    expect(result[0]).toMatchObject({ id: 'order-1', buyer_display_name: 'Jane Reseller' })
    expect(result[0]).not.toHaveProperty('buyer')
    expect(result[1]).toMatchObject({ id: 'order-2', buyer_display_name: null })
  })

  it('only includes Paid, Shipped and Completed orders (no Pending or Payment Failed)', async () => {
    const { supabase, calls } = makeSupabase({ data: [], error: null })

    await getSupplierOrders(supabase)

    expect(calls.inColumn).toBe('status')
    expect(calls.inValues).toEqual(['Paid', 'Shipped', 'Completed'])
  })

  it('returns an empty array (not a throw) on a query error', async () => {
    const { supabase } = makeSupabase({ data: null, error: { message: 'boom' } })

    const result = await getSupplierOrders(supabase)

    expect(result).toEqual([])
  })
})
