import { describe, it, expect } from 'vitest'
import { getSupplierMonthlyGmv } from '../queries/get-supplier-monthly-gmv'
import { getCurrentMonthRange } from '../hooks/month-range'

function makeSupabase(rpcData: unknown, rpcError: unknown = null) {
  return { rpc: async () => ({ data: rpcData, error: rpcError }) }
}

const RANGE = getCurrentMonthRange(new Date(Date.UTC(2026, 7, 15)))

describe('getSupplierMonthlyGmv', () => {
  it('returns the numeric value when the RPC returns a real JS number', async () => {
    const supabase = makeSupabase(12450)
    const result = await getSupplierMonthlyGmv(supabase as any, RANGE)
    expect(result).toBe(12450)
  })

  it('returns the numeric value when the RPC returns a string (a real PostgREST behavior for numeric columns)', async () => {
    const supabase = makeSupabase('12450.50')
    const result = await getSupplierMonthlyGmv(supabase as any, RANGE)
    expect(result).toBe(12450.5)
  })

  it("the zero-order case: coalesce(sum(...), 0) means the RPC itself returns 0, not null — confirms this wrapper passes that through as £0.00's underlying value", async () => {
    const supabase = makeSupabase(0)
    const result = await getSupplierMonthlyGmv(supabase as any, RANGE)
    expect(result).toBe(0)
  })

  it('returns 0 (never throws) on an RPC error', async () => {
    const supabase = makeSupabase(null, { message: 'connection lost' })
    const result = await getSupplierMonthlyGmv(supabase as any, RANGE)
    expect(result).toBe(0)
  })

  it('returns 0 for a non-numeric/unexpected response rather than propagating NaN', async () => {
    const supabase = makeSupabase('not a number')
    const result = await getSupplierMonthlyGmv(supabase as any, RANGE)
    expect(result).toBe(0)
  })

  it('passes the month range as ISO strings to the RPC', async () => {
    let capturedArgs: unknown
    const supabase = {
      rpc: async (_name: string, args: unknown) => {
        capturedArgs = args
        return { data: 0, error: null }
      },
    }

    await getSupplierMonthlyGmv(supabase as any, RANGE)

    expect(capturedArgs).toEqual({
      p_month_start: RANGE.start.toISOString(),
      p_month_end: RANGE.end.toISOString(),
    })
  })
})