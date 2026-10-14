import { describe, it, expect, vi } from 'vitest'
import { getMyLiveSessions, getMyLiveSessionsResult } from '../queries/get-my-live-sessions'

function supabase(result: { data: unknown; error: unknown }) {
  const order = vi.fn().mockResolvedValue(result)
  const eq = vi.fn().mockReturnValue({ order })
  const select = vi.fn().mockReturnValue({ eq })
  return { client: { from: vi.fn().mockReturnValue({ select }) } as never, eq, order }
}

describe('getMyLiveSessionsResult', () => {
  it('returns the supplier’s sessions, scoped and ordered as before', async () => {
    const rows = [{ id: 'a', status: 'Live' }]
    const { client, eq, order } = supabase({ data: rows, error: null })

    expect(await getMyLiveSessionsResult(client, 'u1')).toEqual({ sessions: rows, failed: false })
    expect(eq).toHaveBeenCalledWith('supplier_id', 'u1')
    expect(order).toHaveBeenCalledWith('scheduled_start_at', { ascending: false })
  })

  it('6. reports a failed request separately from an empty result', async () => {
    expect(await getMyLiveSessionsResult(supabase({ data: null, error: { message: 'x' } }).client, 'u1')).toEqual({ sessions: [], failed: true })
    expect(await getMyLiveSessionsResult(supabase({ data: [], error: null }).client, 'u1')).toEqual({ sessions: [], failed: false })
  })

  it('getMyLiveSessions (used by the dashboard) is unchanged: [] on error', async () => {
    expect(await getMyLiveSessions(supabase({ data: null, error: { message: 'x' } }).client, 'u1')).toEqual([])
  })
})
