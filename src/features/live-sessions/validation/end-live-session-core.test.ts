import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/lib/cloudflare/stream', () => ({ deleteLiveInput: vi.fn() }))
vi.mock('../realtime/broadcast-session-ended', () => ({ broadcastSessionEnded: vi.fn() }))

import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { deleteLiveInput } from '../../../lib/cloudflare/stream'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'
import { endLiveSessionCore } from '../server/end-live-session-core'

const VERIFIED = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
const NOT_ENDED_MESSAGE =
  'This live session could not be ended. It may not exist, may not belong to you, or may not currently be live.'

function makeSupabase(options: { ended?: boolean; rpcError?: unknown; cloudflareStreamId?: string | null }) {
  const eq = vi.fn()
  const chain = {
    eq: eq.mockImplementation(() => chain),
    single: vi.fn(() => Promise.resolve({ data: { cloudflare_stream_id: options.cloudflareStreamId ?? null } })),
  }
  const select = vi.fn(() => chain)
  return {
    supabase: {
      rpc: vi.fn().mockResolvedValue({
        data: options.rpcError ? null : [{ ended: options.ended ?? true }],
        error: options.rpcError ?? null,
      }),
      from: vi.fn(() => ({ select })),
      auth: { getUser: vi.fn() },
    },
    eq,
    select,
  }
}

const run = (supabase: unknown, userId = 'supplier-1') =>
  endLiveSessionCore({ supabase: supabase as never, user: { id: userId } }, 'session-1')

beforeEach(() => {
  vi.mocked(getProfileById).mockReset().mockResolvedValue(VERIFIED as never)
  vi.mocked(deleteLiveInput).mockReset().mockResolvedValue(undefined)
  vi.mocked(broadcastSessionEnded).mockReset().mockResolvedValue(undefined)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('endLiveSessionCore (shared core)', () => {
  it('success: RPC, then viewer notification, then Cloudflare cleanup; no warning', async () => {
    const { supabase } = makeSupabase({ ended: true, cloudflareStreamId: 'cf-uid-1' })

    const result = await run(supabase)

    expect(result).toEqual({ success: true, cloudflareCleanupWarning: undefined })
    expect(supabase.rpc).toHaveBeenCalledTimes(1)
    expect(supabase.rpc).toHaveBeenCalledWith('end_live_session', { p_live_session_id: 'session-1' })
    expect(broadcastSessionEnded).toHaveBeenCalledWith('session-1')
    expect(deleteLiveInput).toHaveBeenCalledWith('cf-uid-1')
    const order = [
      supabase.rpc.mock.invocationCallOrder[0],
      vi.mocked(broadcastSessionEnded).mock.invocationCallOrder[0],
      vi.mocked(deleteLiveInput).mock.invocationCallOrder[0],
    ]
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('looks up the live input only for the caller’s own session (ctx.user.id)', async () => {
    const { supabase, eq } = makeSupabase({ ended: true, cloudflareStreamId: 'cf-uid-1' })

    await run(supabase, 'supplier-7')

    expect(getProfileById).toHaveBeenCalledWith(supabase, 'supplier-7')
    expect(supabase.from).toHaveBeenCalledWith('live_sessions')
    expect(eq).toHaveBeenCalledWith('id', 'session-1')
    expect(eq).toHaveBeenCalledWith('supplier_id', 'supplier-7')
  })

  it('session belonging to another supplier, missing, or not Live (RPC ends nothing): one message, no side effects', async () => {
    const { supabase } = makeSupabase({ ended: false, cloudflareStreamId: 'cf-uid-1' })

    const result = await run(supabase)

    expect(result).toEqual({ success: false, error: NOT_ENDED_MESSAGE })
    expect(broadcastSessionEnded).not.toHaveBeenCalled()
    expect(supabase.from).not.toHaveBeenCalled()
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })

  it('RPC returns no rows: treated as not ended', async () => {
    const { supabase } = makeSupabase({})
    supabase.rpc.mockResolvedValue({ data: [], error: null })

    expect(await run(supabase)).toEqual({ success: false, error: NOT_ENDED_MESSAGE })
    expect(broadcastSessionEnded).not.toHaveBeenCalled()
  })

  it('database transition failure (RPC error): error, no notification, no cleanup', async () => {
    const { supabase } = makeSupabase({ rpcError: { message: 'timeout' }, cloudflareStreamId: 'cf-uid-1' })

    const result = await run(supabase)

    expect(result).toEqual({ success: false, error: 'This live session could not be ended.' })
    expect(broadcastSessionEnded).not.toHaveBeenCalled()
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })

  it.each([
    ['no profile', null, 'No business profile found for this account.'],
    ['a reseller', { ...VERIFIED, role: 'reseller' }, 'Only suppliers can end live sessions.'],
    ['an unverified supplier', { ...VERIFIED, supplier_verification_status: 'Pending' }, 'Your supplier account must be verified before ending a live session.'],
  ])('%s: rejected before the RPC', async (_name, profile, error) => {
    vi.mocked(getProfileById).mockResolvedValue(profile as never)
    const { supabase } = makeSupabase({ ended: true })

    expect(await run(supabase)).toEqual({ success: false, error })
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('viewer notification failure: still success, logged, and Cloudflare cleanup still runs', async () => {
    vi.mocked(broadcastSessionEnded).mockRejectedValue(new Error('realtime unreachable'))
    const { supabase } = makeSupabase({ ended: true, cloudflareStreamId: 'cf-uid-1' })

    const result = await run(supabase)

    expect(result).toEqual({ success: true, cloudflareCleanupWarning: undefined })
    expect(deleteLiveInput).toHaveBeenCalledWith('cf-uid-1')
    expect(console.error).toHaveBeenCalledWith(
      'Failed to broadcast session-ended for session session-1:',
      expect.any(Error)
    )
  })

  it('Cloudflare cleanup failure after the transition: success with a warning, nothing undone', async () => {
    vi.mocked(deleteLiveInput).mockRejectedValue(new Error('cloudflare unreachable'))
    const { supabase } = makeSupabase({ ended: true, cloudflareStreamId: 'cf-uid-1' })

    const result = await run(supabase)

    expect(result).toEqual({
      success: true,
      cloudflareCleanupWarning:
        'The session ended, but the live broadcast could not be fully stopped on the streaming provider. It may need manual cleanup.',
    })
    expect(supabase.rpc).toHaveBeenCalledTimes(1)
    expect(broadcastSessionEnded).toHaveBeenCalledWith('session-1')
  })

  it('no cloudflare_stream_id: ends cleanly with no cleanup attempt', async () => {
    const { supabase } = makeSupabase({ ended: true, cloudflareStreamId: null })

    expect(await run(supabase)).toEqual({ success: true, cloudflareCleanupWarning: undefined })
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })

  it('never re-authenticates: identity comes from ctx.user', async () => {
    const { supabase } = makeSupabase({ ended: true })

    await run(supabase)

    expect(supabase.auth.getUser).not.toHaveBeenCalled()
  })
})
