import { describe, it, expect, vi, beforeEach } from 'vitest'

const cache = vi.hoisted(() => ({ refreshPublicData: vi.fn() }))
vi.mock('@/lib/cache/public-cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/cache/public-cache')>()),
  refreshPublicData: cache.refreshPublicData,
}))

import { recordBroadcastHeartbeat } from '../server/record-heartbeat-core'

// Stands in for record_broadcast_heartbeat(): like the SECURITY DEFINER
// RPC, it returns a row only for a Live session owned by the caller
// (auth.uid()) and an empty set otherwise.
function fakeRpc(callerId: string, sessions: Record<string, { supplier_id: string; status: string }>) {
  return vi.fn(async (_fn: string, args: { p_live_session_id: string }) => {
    const session = sessions[args.p_live_session_id]
    if (!session || session.supplier_id !== callerId || session.status !== 'Live') {
      return { data: [], error: null }
    }
    return {
      data: [
        {
          broadcast_started_at: '2026-10-12T10:00:40Z',
          broadcast_last_seen_at: '2026-10-12T10:05:00Z',
          server_now: '2026-10-12T10:05:00.123Z',
        },
      ],
      error: null,
    }
  })
}

const sessions = {
  'own-live': { supplier_id: 'supplier-1', status: 'Live' },
  'other-live': { supplier_id: 'supplier-2', status: 'Live' },
  'own-ended': { supplier_id: 'supplier-1', status: 'Ended' },
  'own-expired': { supplier_id: 'supplier-1', status: 'Expired' },
}

const ctx = (rpc: ReturnType<typeof vi.fn>) => ({ supabase: { rpc } as never })

describe('recordBroadcastHeartbeat (shared core)', () => {
  it('eligible session: calls the RPC with the session id and returns the server timing', async () => {
    const rpc = fakeRpc('supplier-1', sessions)

    const result = await recordBroadcastHeartbeat(ctx(rpc), 'own-live')

    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('record_broadcast_heartbeat', { p_live_session_id: 'own-live' })
    expect(result).toEqual({
      status: 'recorded',
      broadcastStartedAt: '2026-10-12T10:00:40Z',
      broadcastLastSeenAt: '2026-10-12T10:05:00Z',
      serverNow: '2026-10-12T10:05:00.123Z',
    })
  })

  it.each([
    ['session not found', 'missing'],
    ['session owned by another supplier', 'other-live'],
    ['session already ended', 'own-ended'],
    ['session expired', 'own-expired'],
  ])('%s: inactive (indistinguishable on purpose)', async (_label, sessionId) => {
    const result = await recordBroadcastHeartbeat(ctx(fakeRpc('supplier-1', sessions)), sessionId)

    expect(result).toEqual({ status: 'inactive' })
  })

  it.each([
    ['null data', null],
    ['non-array data', { broadcast_started_at: 'x' }],
  ])('RPC returns %s: inactive', async (_label, data) => {
    const rpc = vi.fn().mockResolvedValue({ data, error: null })

    expect(await recordBroadcastHeartbeat(ctx(rpc), 'own-live')).toEqual({ status: 'inactive' })
  })

  it('RPC error: unavailable (transient), never inactive', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'timeout' } })

    expect(await recordBroadcastHeartbeat(ctx(rpc), 'own-live')).toEqual({ status: 'unavailable' })
  })

  it('returns only the three timing fields from the first row', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [
        { broadcast_started_at: 'a', broadcast_last_seen_at: 'b', server_now: 'c', extra: 'ignored' },
        { broadcast_started_at: 'z', broadcast_last_seen_at: 'z', server_now: 'z' },
      ],
      error: null,
    })

    expect(await recordBroadcastHeartbeat(ctx(rpc), 'own-live')).toEqual({
      status: 'recorded',
      broadcastStartedAt: 'a',
      broadcastLastSeenAt: 'b',
      serverNow: 'c',
    })
  })

  it('uses only the RPC: no other query, no auth lookup', async () => {
    const rpc = fakeRpc('supplier-1', sessions)
    const from = vi.fn()
    const getUser = vi.fn()

    await recordBroadcastHeartbeat({ supabase: { rpc, from, auth: { getUser } } as never }, 'own-live')

    expect(from).not.toHaveBeenCalled()
    expect(getUser).not.toHaveBeenCalled()
  })
})

describe('first heartbeat refreshes the cached browsing pages ("starting soon" becomes live)', () => {
  beforeEach(() => {
  cache.refreshPublicData.mockReset()
})

  const row = (startedAt: string, now: string) =>
    vi.fn(async () => ({
      data: [{ broadcast_started_at: startedAt, broadcast_last_seen_at: now, server_now: now }],
      error: null,
    }))

  it('the heartbeat that starts the broadcast (started_at set to now() by this statement): refresh live', async () => {
    const rpc = row('2026-10-12T10:00:00.5Z', '2026-10-12T10:00:00.5Z')

    await recordBroadcastHeartbeat({ supabase: { rpc } as never }, 'own-live')

    expect(cache.refreshPublicData).toHaveBeenCalledWith('public:live', expect.stringMatching(/^public:live-session:/))
  })

  it('every later heartbeat (every 15 s) changes nothing public: no refresh', async () => {
    const rpc = row('2026-10-12T10:00:00.5Z', '2026-10-12T10:05:00.5Z')

    await recordBroadcastHeartbeat({ supabase: { rpc } as never }, 'own-live')

    expect(cache.refreshPublicData).not.toHaveBeenCalled()
  })
})
