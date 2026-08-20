import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { fulfillOrder } from '../actions/fulfill-order'

const VERIFIED_SUPPLIER = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
const RESELLER = { id: 'buyer-1', role: 'reseller', supplier_verification_status: 'NotApplied' }

function makeSupabase(rpcData: unknown, rpcError: unknown = null, userId = 'supplier-1') {
  const auth = { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } } }) }
  const rpc = vi.fn().mockResolvedValue({ data: rpcData, error: rpcError })
  return { auth, rpc }
}

beforeEach(() => {
  vi.mocked(getProfileById).mockReset()
})

describe('fulfillOrder', () => {
  it('supplier can fulfill their own Paid order', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase([{ order_id: 'order-1', outcome: 'fulfilled' }])
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await fulfillOrder('order-1', null, new FormData())

    expect(result).toEqual({ success: true, outcome: 'fulfilled' })
    expect(supabase.rpc).toHaveBeenCalledWith('fulfill_order', { p_order_id: 'order-1' })
  })

  it('a reseller cannot fulfill an order — rejected before the RPC is even called', async () => {
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    const supabase = makeSupabase(null)
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await fulfillOrder('order-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it("another supplier's order (RPC returns not_found — ownership check happened at the DB level) surfaces a generic, non-leaking error", async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase([{ order_id: null, outcome: 'not_found' }])
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await fulfillOrder('someone-elses-order', null, new FormData())

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toContain('does not exist, or does not belong')
    }
  })

  it('a Pending order cannot be fulfilled (RPC returns not_paid)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase([{ order_id: 'order-1', outcome: 'not_paid' }])
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await fulfillOrder('order-1', null, new FormData())

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toContain('currently Paid')
    }
  })

  it('a Payment Failed order cannot be fulfilled (same not_paid outcome — RPC only special-cases Paid and Fulfilled)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase([{ order_id: 'order-1', outcome: 'not_paid' }])
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await fulfillOrder('order-1', null, new FormData())

    expect(result.success).toBe(false)
  })

  it('a Completed order cannot be fulfilled (same not_paid outcome)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase([{ order_id: 'order-1', outcome: 'not_paid' }])
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await fulfillOrder('order-1', null, new FormData())

    expect(result.success).toBe(false)
  })

  it('an already-Fulfilled order is handled idempotently — reported as success, not an error', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase([{ order_id: 'order-1', outcome: 'already_fulfilled' }])
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await fulfillOrder('order-1', null, new FormData())

    expect(result).toEqual({ success: true, outcome: 'already_fulfilled' })
  })

  it('surfaces a generic error if the RPC call itself errors, without leaking raw DB error text', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase(null, { message: 'raw postgres internals should not leak' })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await fulfillOrder('order-1', null, new FormData())

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).not.toContain('postgres')
    }
  })

  it('rejects when not signed in', async () => {
    const supabase = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) }, rpc: vi.fn() }
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await fulfillOrder('order-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })
})