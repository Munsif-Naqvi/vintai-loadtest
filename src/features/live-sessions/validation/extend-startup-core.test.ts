import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))

import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { extendStartup } from '../server/extend-startup-core'

const VERIFIED = { id: 'u1', role: 'supplier', supplier_verification_status: 'Verified' }
const LIVE_ROW = { status: 'Live', started_at: '2026-10-12T10:00:00Z', broadcast_started_at: null, startup_extended_at: null }
const NOW = '2026-10-12T10:04:00.000Z'

function client(opts: { rpc?: { data: unknown; error: unknown }; session?: Record<string, unknown> | null }) {
  const eq = vi.fn()
  const sessionQuery = {
    eq: eq.mockImplementation(() => sessionQuery),
    maybeSingle: () => Promise.resolve({ data: opts.session ?? null, error: null }),
  }
  const select = vi.fn(() => sessionQuery)
  return {
    supabase: {
      rpc: vi.fn().mockResolvedValue(opts.rpc ?? { data: [], error: null }),
      from: vi.fn(() => ({ select })),
      auth: { getUser: vi.fn() },
    },
    eq,
    select,
  }
}

const run = (c: ReturnType<typeof client>, userId = 'u1') =>
  extendStartup({ supabase: c.supabase as never, user: { id: userId } }, 's1')

beforeEach(() => {
  vi.mocked(getProfileById).mockReset().mockResolvedValue(VERIFIED as never)
  vi.useFakeTimers()
  vi.setSystemTime(new Date(NOW))
})

afterEach(() => vi.useRealTimers())

describe('extendStartup (shared core)', () => {
  it('valid request: one RPC call, granted with the RPC’s own timing and server time', async () => {
    const c = client({
      rpc: { data: [{ started_at: '2026-10-12T10:00:00Z', startup_extended_at: '2026-10-12T10:02:35Z', server_now: '2026-10-12T10:02:35.5Z' }], error: null },
    })

    const result = await run(c)

    expect(c.supabase.rpc).toHaveBeenCalledTimes(1)
    expect(c.supabase.rpc).toHaveBeenCalledWith('extend_broadcast_startup', { p_live_session_id: 's1' })
    expect(c.supabase.from).not.toHaveBeenCalled()
    expect(result).toEqual({
      success: true,
      state: {
        status: 'Live',
        startedAt: '2026-10-12T10:00:00Z',
        broadcastStartedAt: null,
        startupExtendedAt: '2026-10-12T10:02:35Z',
        serverNow: '2026-10-12T10:02:35.5Z',
      },
    })
  })

  it('uses ctx.user for the profile check and the owner-filtered read-back', async () => {
    const c = client({ session: LIVE_ROW })

    await run(c, 'supplier-7')

    expect(getProfileById).toHaveBeenCalledWith(c.supabase, 'supplier-7')
    expect(c.supabase.from).toHaveBeenCalledWith('live_sessions')
    expect(c.eq).toHaveBeenCalledWith('id', 's1')
    expect(c.eq).toHaveBeenCalledWith('supplier_id', 'supplier-7')
  })

  it('session not owned by the caller (or missing): unauthorized, no state', async () => {
    const result = await run(client({ session: null }))

    expect(result).toEqual({
      success: false,
      reason: 'unauthorized',
      error: 'This live session does not exist, or does not belong to you.',
      state: null,
    })
  })

  it.each([
    ['already used', { ...LIVE_ROW, startup_extended_at: '2026-10-12T10:02:35Z' }, 'already_extended', 'The extension has already been used for this session.'],
    ['broadcasting already started', { ...LIVE_ROW, broadcast_started_at: '2026-10-12T10:01:00Z' }, 'broadcasting', 'Broadcasting has already started, so no extension is needed.'],
    ['session ended', { ...LIVE_ROW, status: 'Ended' }, 'not_live', 'This session is no longer live, so it can’t be extended.'],
    ['session expired', { ...LIVE_ROW, status: 'Expired' }, 'not_live', 'This session is no longer live, so it can’t be extended.'],
    ['session still Scheduled (never started)', { ...LIVE_ROW, status: 'Scheduled', started_at: null }, 'not_live', 'This session is no longer live, so it can’t be extended.'],
    ['startup deadline already passed', LIVE_ROW, 'expired', 'The startup window has already ended, so it can’t be extended.'],
  ])('refused — %s: reason, message and the authoritative state with server time', async (_name, row, reason, error) => {
    const result = await run(client({ session: row }))

    expect(result).toEqual({
      success: false,
      reason,
      error,
      state: {
        status: row.status,
        startedAt: row.started_at,
        broadcastStartedAt: row.broadcast_started_at,
        startupExtendedAt: row.startup_extended_at,
        serverNow: NOW,
      },
    })
  })

  it('RPC error: retryable error with the read-back state, never a grant', async () => {
    const result = await run(client({ rpc: { data: null, error: { message: 'timeout' } }, session: LIVE_ROW }))

    expect(result).toMatchObject({ success: false, reason: 'error', state: { status: 'Live', serverNow: NOW } })
  })

  it('RPC error on a session the caller cannot read: unauthorized (ownership checked first)', async () => {
    const result = await run(client({ rpc: { data: null, error: { message: 'timeout' } }, session: null }))

    expect(result).toMatchObject({ success: false, reason: 'unauthorized', state: null })
  })

  it.each([
    ['no profile', null],
    ['a reseller', { ...VERIFIED, role: 'reseller' }],
    ['a pending supplier', { ...VERIFIED, supplier_verification_status: 'Pending' }],
    ['a rejected supplier', { ...VERIFIED, supplier_verification_status: 'Rejected' }],
  ])('%s: unauthorized before any RPC or query', async (_name, profile) => {
    vi.mocked(getProfileById).mockResolvedValue(profile as never)
    const c = client({ session: LIVE_ROW })

    const result = await run(c)

    expect(result).toEqual({
      success: false,
      reason: 'unauthorized',
      error: 'Only verified suppliers can extend the startup window.',
      state: null,
    })
    expect(c.supabase.rpc).not.toHaveBeenCalled()
    expect(c.supabase.from).not.toHaveBeenCalled()
  })

  it('never re-authenticates: identity comes from ctx.user', async () => {
    const c = client({ session: LIVE_ROW })

    await run(c)

    expect(c.supabase.auth.getUser).not.toHaveBeenCalled()
  })
})
