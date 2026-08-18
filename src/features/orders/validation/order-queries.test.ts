import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { getOwnedOrder } from '../queries/get-owned-order'
import { getOrderStatus } from '../actions/get-order-status'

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

beforeEach(() => {
  vi.mocked(createClient).mockReset()
})

describe('getOwnedOrder', () => {
  it('returns the order row on success', async () => {
    const order = { id: 'order-1', status: 'Pending', buyer_id: 'buyer-1' }
    const supabase = makeSupabase(order)

    const result = await getOwnedOrder(supabase as any, 'order-1')

    expect(result).toEqual(order)
  })

  it('returns null for an order belonging to another buyer (RLS finds no row) — cannot distinguish from nonexistent, by design', async () => {
    const supabase = makeSupabase(null, { message: 'not found' })

    const result = await getOwnedOrder(supabase as any, 'someone-elses-order')

    expect(result).toBeNull()
  })
})

describe('getOrderStatus', () => {
  it('returns just the status field', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase({ status: 'Paid' }) as any)

    const result = await getOrderStatus('order-1')

    expect(result).toEqual({ status: 'Paid' })
  })

  it('returns null for an order not owned by the caller (RLS)', async () => {
    vi.mocked(createClient).mockResolvedValue(
      makeSupabase(null, { message: 'not found' }) as any
    )

    const result = await getOrderStatus('someone-elses-order')

    expect(result).toBeNull()
  })
})