import { describe, it, expect, vi } from 'vitest'
import { getPublicLiveSessions } from '../queries/get-public-live-sessions'

const NOW = Date.parse('2026-10-12T10:00:00.000Z')
const ago = (ms: number) => new Date(NOW - ms).toISOString()

function supabaseReturning(rows: unknown[]) {
  const eq = vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: rows, error: null }) })
  const select = vi.fn().mockReturnValue({ eq })
  return { client: { from: vi.fn().mockReturnValue({ select }) } as never, select, eq }
}

describe('getPublicLiveSessions — 10. buyer-facing availability', () => {
  it('returns only sessions that are starting soon, broadcasting, or reconnecting, each labelled', async () => {
    const { client } = supabaseReturning([
      { id: 'starting', title: 'A', status: 'Live', started_at: ago(30_000), broadcast_started_at: null, broadcast_last_seen_at: null, startup_extended_at: null },
      { id: 'idle', title: 'B', status: 'Live', started_at: ago(190_000), broadcast_started_at: null, broadcast_last_seen_at: null, startup_extended_at: null },
      { id: 'extended', title: 'G', status: 'Live', started_at: ago(250_000), broadcast_started_at: null, broadcast_last_seen_at: null, startup_extended_at: ago(100_000) },
      { id: 'extended-over', title: 'H', status: 'Live', started_at: ago(310_000), broadcast_started_at: null, broadcast_last_seen_at: null, startup_extended_at: ago(150_000) },
      { id: 'live', title: 'C', status: 'Live', started_at: ago(600_000), broadcast_started_at: ago(590_000), broadcast_last_seen_at: ago(3_000), startup_extended_at: null },
      { id: 'reconnecting', title: 'D', status: 'Live', started_at: ago(600_000), broadcast_started_at: ago(590_000), broadcast_last_seen_at: ago(40_000), startup_extended_at: null },
      { id: 'dropped', title: 'E', status: 'Live', started_at: ago(600_000), broadcast_started_at: ago(590_000), broadcast_last_seen_at: ago(120_000), startup_extended_at: null },
      { id: 'overtime', title: 'F', status: 'Live', started_at: ago(3_700_000), broadcast_started_at: ago(3_650_000), broadcast_last_seen_at: ago(1_000), startup_extended_at: null },
    ])

    const result = await getPublicLiveSessions(client, NOW)

    expect(result).toEqual([
      { id: 'starting', title: 'A', availability: 'starting_soon' },
      { id: 'extended', title: 'G', availability: 'starting_soon' },
      { id: 'live', title: 'C', availability: 'live' },
      { id: 'reconnecting', title: 'D', availability: 'reconnecting' },
    ])
  })

  it('still only queries Live sessions, and selects the broadcast timing columns', async () => {
    const { client, select, eq } = supabaseReturning([])

    await getPublicLiveSessions(client, NOW)

    expect(eq).toHaveBeenCalledWith('status', 'Live')
    expect(select.mock.calls[0][0]).toContain('startup_extended_at')
  })
})
