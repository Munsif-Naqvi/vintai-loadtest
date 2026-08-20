import { describe, it, expect } from 'vitest'
import { getSupplierOrderDetail } from '../queries/get-supplier-order-detail'

function makeSupabase(row: unknown, error: unknown = null) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: row, error }),
        }),
      }),
    }),
  }
}

describe('getSupplierOrderDetail — the actual protection against URL/order-id tampering', () => {
  it('returns the order (with flattened buyer_display_name) when it belongs to the caller', async () => {
    const supabase = makeSupabase({
      id: 'order-1',
      order_number: 'VNT-1000',
      status: 'Paid',
      buyer: { display_name: 'Jane Reseller' },
    })

    const result = await getSupplierOrderDetail(supabase as any, 'order-1')

    expect(result).toMatchObject({ id: 'order-1', buyer_display_name: 'Jane Reseller' })
    expect(result).not.toHaveProperty('buyer')
  })

  it('returns null for an order belonging to a different supplier — RLS finds no row, not a leaked "exists but not yours" signal', async () => {
    // This is the actual mechanism that makes URL/order-id tampering
    // safe: orders_select_supplier RLS means a different supplier's
    // order simply never matches any row for this caller's session,
    // regardless of what id is requested. This function has no
    // additional ownership check of its own — it doesn't need one,
    // since RLS already makes it structurally impossible to receive a
    // row that isn't the caller's.
    const supabase = makeSupabase(null, { message: 'no rows' })

    const result = await getSupplierOrderDetail(supabase as any, 'someone-elses-order')

    expect(result).toBeNull()
  })

  it('returns null for a nonexistent order id — identical outcome to "not yours", by design', async () => {
    const supabase = makeSupabase(null, { message: 'no rows' })

    const result = await getSupplierOrderDetail(supabase as any, 'does-not-exist-at-all')

    expect(result).toBeNull()
  })
})