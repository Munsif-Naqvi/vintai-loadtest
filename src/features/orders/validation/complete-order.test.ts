import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { completeOrder } from '../actions/complete-order'

const RESELLER = { id: 'buyer-1', role: 'reseller', supplier_verification_status: 'NotApplied' }
const SUPPLIER = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }

function makeSupabase(rpcData: unknown, rpcError: unknown = null, userId = 'buyer-1') {
  const auth = { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } } }) }
  const rpc = vi.fn().mockResolvedValue({ data: rpcData, error: rpcError })
  return { auth, rpc }
}

beforeEach(() => {
  vi.mocked(getProfileById).mockReset()
})

describe('completeOrder', () => {
  it('an authorized reseller can transition Shipped → Completed', async () => {
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    const supabase = makeSupabase([{ order_id: 'order-1', outcome: 'completed' }])
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await completeOrder('order-1', null, new FormData())

    expect(result).toEqual({ success: true, outcome: 'completed' })
    expect(supabase.rpc).toHaveBeenCalledWith('complete_order', { p_order_id: 'order-1' })
  })

  it('a reseller cannot complete a Paid order (RPC returns not_shipped)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    const supabase = makeSupabase([{ order_id: 'order-1', outcome: 'not_shipped' }])
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await completeOrder('order-1', null, new FormData())

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toContain('currently Shipped')
    }
  })

  it("a reseller cannot complete another reseller's order (RPC returns not_found)", async () => {
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    const supabase = makeSupabase([{ order_id: null, outcome: 'not_found' }])
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await completeOrder('someone-elses-order', null, new FormData())

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toContain('does not exist, or does not belong')
    }
  })

  it('a supplier cannot complete an order — rejected before the RPC is even called', async () => {
    vi.mocked(getProfileById).mockResolvedValue(SUPPLIER as any)
    const supabase = makeSupabase(null)
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await completeOrder('order-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('an already-Completed order is handled idempotently — reported as success, not an error', async () => {
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    const supabase = makeSupabase([{ order_id: 'order-1', outcome: 'already_completed' }])
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await completeOrder('order-1', null, new FormData())

    expect(result).toEqual({ success: true, outcome: 'already_completed' })
  })

  it('a Payment Failed order cannot be transitioned (same not_shipped outcome)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    const supabase = makeSupabase([{ order_id: 'order-1', outcome: 'not_shipped' }])
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await completeOrder('order-1', null, new FormData())

    expect(result.success).toBe(false)
  })

  it('rejects when not signed in', async () => {
    const supabase = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) }, rpc: vi.fn() }
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await completeOrder('order-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('surfaces a generic error if the RPC call itself errors, without leaking raw DB error text', async () => {
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    const supabase = makeSupabase(null, { message: 'raw postgres internals should not leak' })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await completeOrder('order-1', null, new FormData())

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).not.toContain('postgres')
    }
  })
})