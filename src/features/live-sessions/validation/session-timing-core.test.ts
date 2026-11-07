import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { getLiveSessionTiming } from '../server/session-timing-core'

const NOW = '2026-10-12T10:20:00.000Z'

const ROW = {
  id: 's1',
  title: 'Denim drop',
  status: 'Live',
  started_at: '2026-10-12T10:00:00Z',
  ended_at: null,
  broadcast_started_at: '2026-10-12T10:00:40Z',
  broadcast_last_seen_at: '2026-10-12T10:19:55Z',
  startup_extended_at: '2026-10-12T10:02:35Z',
}

// A live_sessions table that honours the .eq() filters the real query
// sends, like PostgREST + RLS would: .single() errors unless exactly one
// row matches.
function fakeSupabase(rows: Record<string, unknown>[], failWith?: { message: string }) {
  const filters: Record<string, unknown> = {}
  const select = vi.fn()
  const query = {
    eq: vi.fn((column: string, value: unknown) => {
      filters[column] = value
      return query
    }),
    single: vi.fn(async () => {
      if (failWith) return { data: null, error: failWith }
      const matches = rows.filter((row) => Object.entries(filters).every(([k, v]) => row[k] === v))
      return matches.length === 1
        ? { data: matches[0], error: null }
        : { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } }
    }),
  }
  select.mockReturnValue(query)
  const supabase = {
    from: vi.fn(() => ({ select })),
    rpc: vi.fn(),
    auth: { getUser: vi.fn() },
  }
  return { supabase, query, select }
}

const run = (supabase: unknown, userId: string, sessionId = 's1') =>
  getLiveSessionTiming({ supabase: supabase as never, user: { id: userId } }, sessionId)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(NOW))
})

afterEach(() => vi.useRealTimers())

describe('getLiveSessionTiming (shared core)', () => {
  it('owned session: lifecycle timestamps plus the server clock, and the full owned session', async () => {
    const { supabase } = fakeSupabase([{ ...ROW, supplier_id: 'u1' }])

    const result = await run(supabase, 'u1')

    expect(result).toEqual({
      ok: true,
      session: { ...ROW, supplier_id: 'u1' },
      timing: {
        status: 'Live',
        startedAt: '2026-10-12T10:00:00Z',
        broadcastStartedAt: '2026-10-12T10:00:40Z',
        broadcastLastSeenAt: '2026-10-12T10:19:55Z',
        startupExtendedAt: '2026-10-12T10:02:35Z',
        endedAt: null,
        serverNow: NOW,
      },
    })
  })

  it('maps an Expired session’s ended_at and null broadcast fields as stored', async () => {
    const expired = { ...ROW, status: 'Expired', ended_at: '2026-10-12T11:00:40Z', startup_extended_at: null, supplier_id: 'u1' }
    const { supabase } = fakeSupabase([expired])

    const result = await run(supabase, 'u1')

    expect(result.ok && result.timing).toMatchObject({ status: 'Expired', endedAt: '2026-10-12T11:00:40Z', startupExtendedAt: null })
  })

  it('reads live_sessions filtered by the session id and ctx.user.id as supplier', async () => {
    const { supabase, query, select } = fakeSupabase([{ ...ROW, supplier_id: 'u1' }])

    await run(supabase, 'u1')

    expect(supabase.from).toHaveBeenCalledWith('live_sessions')
    expect(select).toHaveBeenCalledWith(
      'id, title, status, started_at, ended_at, broadcast_started_at, broadcast_last_seen_at, startup_extended_at'
    )
    expect(query.eq).toHaveBeenCalledWith('id', 's1')
    expect(query.eq).toHaveBeenCalledWith('supplier_id', 'u1')
  })

  it('missing session: not_found', async () => {
    const { supabase } = fakeSupabase([{ ...ROW, supplier_id: 'u1' }])

    expect(await run(supabase, 'u1', 'nope')).toEqual({ ok: false, reason: 'not_found' })
  })

  it('session belonging to another supplier: not_found (never confirms it exists)', async () => {
    const { supabase } = fakeSupabase([{ ...ROW, supplier_id: 'u2' }])

    expect(await run(supabase, 'u1')).toEqual({ ok: false, reason: 'not_found' })
  })

  it('database error: not_found, as the workspace page has always treated it', async () => {
    const { supabase } = fakeSupabase([{ ...ROW, supplier_id: 'u1' }], { message: 'connection reset' })

    expect(await run(supabase, 'u1')).toEqual({ ok: false, reason: 'not_found' })
  })

  it('one read only: no RPC, no re-authentication', async () => {
    const { supabase } = fakeSupabase([{ ...ROW, supplier_id: 'u1' }])

    await run(supabase, 'u1')

    expect(supabase.from).toHaveBeenCalledTimes(1)
    expect(supabase.rpc).not.toHaveBeenCalled()
    expect(supabase.auth.getUser).not.toHaveBeenCalled()
  })
})
