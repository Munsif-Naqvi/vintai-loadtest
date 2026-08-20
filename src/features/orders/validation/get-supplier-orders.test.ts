import { describe, it, expect } from 'vitest'
import { getSupplierOrders } from '../queries/get-supplier-orders'

describe('getSupplierOrders — with joined buyer display_name', () => {
  it('flattens the joined buyer.display_name onto each order as buyer_display_name', async () => {
    const rows = [
      { id: 'order-1', status: 'Paid', buyer: { display_name: 'Jane Reseller' } },
      { id: 'order-2', status: 'Paid', buyer: { display_name: null } },
    ]
    const supabase = {
      from: () => ({
        select: (columns: string) => {
          expect(columns).toContain('buyer:users(display_name)')
          return { order: () => Promise.resolve({ data: rows, error: null }) }
        },
      }),
    } as any

    const result = await getSupplierOrders(supabase)

    expect(result[0]).toMatchObject({ id: 'order-1', buyer_display_name: 'Jane Reseller' })
    expect(result[0]).not.toHaveProperty('buyer')
    expect(result[1]).toMatchObject({ id: 'order-2', buyer_display_name: null })
  })

  it('returns an empty array (not a throw) on a query error', async () => {
    const supabase = {
      from: () => ({
        select: () => ({ order: () => Promise.resolve({ data: null, error: { message: 'boom' } }) }),
      }),
    } as any

    const result = await getSupplierOrders(supabase)

    expect(result).toEqual([])
  })
})