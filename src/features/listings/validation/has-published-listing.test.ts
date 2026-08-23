import { describe, it, expect } from 'vitest'
import { hasPublishedListing } from '../queries/has-published-listing'

function makeSupabase(rows: unknown[] | null, error: unknown = null) {
  const eqCalls: [string, unknown][] = []
  const chain: any = {
    eq: (col: string, val: unknown) => {
      eqCalls.push([col, val])
      return chain
    },
    limit: () => Promise.resolve({ data: rows, error }),
  }
  return { supabase: { from: () => ({ select: () => chain }) }, eqCalls }
}

describe('hasPublishedListing', () => {
  it('returns true when at least one Published listing exists', async () => {
    const { supabase } = makeSupabase([{ id: 'listing-1' }])

    const result = await hasPublishedListing(supabase as any, 'supplier-1')

    expect(result).toBe(true)
  })

  it('returns false when no Published listing exists (empty result)', async () => {
    const { supabase } = makeSupabase([])

    const result = await hasPublishedListing(supabase as any, 'supplier-1')

    expect(result).toBe(false)
  })

  it('scopes by both supplier_id and status = Published', async () => {
    const { supabase, eqCalls } = makeSupabase([{ id: 'listing-1' }])

    await hasPublishedListing(supabase as any, 'supplier-1')

    expect(eqCalls).toContainEqual(['supplier_id', 'supplier-1'])
    expect(eqCalls).toContainEqual(['status', 'Published'])
  })

  it('fails closed (returns false) on a query error, rather than allowing the gate to pass on an unverified assumption', async () => {
    const { supabase } = makeSupabase(null, { message: 'connection lost' })

    const result = await hasPublishedListing(supabase as any, 'supplier-1')

    expect(result).toBe(false)
  })
})