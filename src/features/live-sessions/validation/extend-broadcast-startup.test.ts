import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { extendBroadcastStartup } from '../actions/extend-broadcast-startup'

const VERIFIED = { id: 'u1', role: 'supplier', supplier_verification_status: 'Verified' }

function client(opts: {
  rpc?: { data: unknown; error: unknown }
  session?: Record<string, unknown> | null
  user?: object | null
}) {
  const sessionQuery = {
    eq: () => sessionQuery,
    maybeSingle: () => Promise.resolve({ data: opts.session ?? null, error: null }),
  }
  return {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: opts.user === undefined ? { id: 'u1' } : opts.user } }) },
    rpc: vi.fn().mockResolvedValue(opts.rpc ?? { data: [], error: null }),
    from: vi.fn(() => ({ select: () => sessionQuery })),
  }
}

const LIVE_ROW = { status: 'Live', started_at: '2026-10-12T10:00:00Z', broadcast_started_at: null, startup_extended_at: null }

beforeEach(() => {
  vi.mocked(getProfileById).mockResolvedValue(VERIFIED as never)
})

describe('extendBroadcastStartup', () => {
  it('3. grants through extend_broadcast_startup and returns the authoritative timing', async () => {
    const c = client({
      rpc: { data: [{ started_at: '2026-10-12T10:00:00Z', startup_extended_at: '2026-10-12T10:02:35Z', server_now: '2026-10-12T10:02:35Z' }], error: null },
    })
    vi.mocked(createClient).mockResolvedValue(c as never)

    const result = await extendBroadcastStartup('s1')

    expect(c.rpc).toHaveBeenCalledTimes(1)
    expect(c.rpc).toHaveBeenCalledWith('extend_broadcast_startup', { p_live_session_id: 's1' })
    expect(result).toEqual({
      success: true,
      state: {
        status: 'Live',
        startedAt: '2026-10-12T10:00:00Z',
        broadcastStartedAt: null,
        startupExtendedAt: '2026-10-12T10:02:35Z',
        serverNow: '2026-10-12T10:02:35Z',
      },
    })
  })

  it.each([
    ['6. already used', { ...LIVE_ROW, startup_extended_at: '2026-10-12T10:02:35Z' }, 'already_extended'],
    ['8. broadcasting already started', { ...LIVE_ROW, broadcast_started_at: '2026-10-12T10:01:00Z' }, 'broadcasting'],
    ['8. session expired', { ...LIVE_ROW, status: 'Expired' }, 'not_live'],
    ['8. session ended', { ...LIVE_ROW, status: 'Ended' }, 'not_live'],
    ['8. startup deadline already passed (sweep not yet run)', LIVE_ROW, 'expired'],
  ])('refused — %s: reports why, with the authoritative state, never success', async (_name, row, reason) => {
    vi.mocked(createClient).mockResolvedValue(client({ session: row }) as never)

    const result = await extendBroadcastStartup('s1')

    expect(result.success).toBe(false)
    expect(!result.success && result.reason).toBe(reason)
    expect(!result.success && result.state?.startupExtendedAt).toBe(row.startup_extended_at)
  })

  it('8. a session the caller does not own is reported as unauthorized', async () => {
    vi.mocked(createClient).mockResolvedValue(client({ session: null }) as never)

    const result = await extendBroadcastStartup('s1')

    expect(result).toMatchObject({ success: false, reason: 'unauthorized', state: null })
  })

  it.each([
    ['signed out', null, VERIFIED],
    ['a reseller', { id: 'u1' }, { ...VERIFIED, role: 'reseller' }],
    ['an unverified supplier', { id: 'u1' }, { ...VERIFIED, supplier_verification_status: 'Pending' }],
  ])('8. %s cannot extend; the RPC is never called', async (_name, user, profile) => {
    const c = client({ user })
    vi.mocked(createClient).mockResolvedValue(c as never)
    vi.mocked(getProfileById).mockResolvedValue(profile as never)

    const result = await extendBroadcastStartup('s1')

    expect(result).toMatchObject({ success: false, reason: 'unauthorized' })
    expect(c.rpc).not.toHaveBeenCalled()
  })

  it('an RPC error is reported as retryable, not as a granted extension', async () => {
    vi.mocked(createClient).mockResolvedValue(client({ rpc: { data: null, error: { message: 'timeout' } }, session: LIVE_ROW }) as never)

    const result = await extendBroadcastStartup('s1')

    expect(result).toMatchObject({ success: false, reason: 'error' })
  })
})
