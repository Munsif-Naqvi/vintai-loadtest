import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/cloudflare/stream', () => ({ deleteLiveInput: vi.fn() }))
vi.mock('../realtime/broadcast-session-ended', () => ({ broadcastSessionEnded: vi.fn() }))
// Pre-existing gap fixed in passing (Sync Broadcast End with Live
// Session refinement): without this, every "expired: true" case below
// — the ones that actually reach revalidatePath() — failed with
// "Invariant: static generation store missing", not because of any
// logic bug, purely because this mock was missing here (end-live-session.test.ts,
// right next to this file, already has the identical mock for the exact
// same reason). This directly blocked genuine automated coverage of the
// one-hour auto-expiry path this refinement's own Test 2 requires.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { deleteLiveInput } from '../../../lib/cloudflare/stream'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'
import { expireLiveSessionIfDue } from '../actions/expire-live-session'

function makeSupabase(options: {
  rpcData?: unknown
  rpcError?: unknown
  cloudflareStreamId?: string | null
  userId?: string | null
}) {
  const auth = {
    getUser: vi.fn().mockResolvedValue({
      data: { user: options.userId === null ? null : { id: options.userId ?? 'supplier-1' } },
    }),
  }
  const rpc = vi.fn().mockResolvedValue({ data: options.rpcData, error: options.rpcError ?? null })
  const from = vi.fn(() => ({
    select: () => ({
      eq: () => ({
        single: () =>
          Promise.resolve({ data: { cloudflare_stream_id: options.cloudflareStreamId ?? null } }),
      }),
    }),
  }))
  return { auth, rpc, from }
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
  vi.mocked(deleteLiveInput).mockReset()
  vi.mocked(broadcastSessionEnded).mockReset()
})

describe('expireLiveSessionIfDue — requirement: only one successful transition (idempotency)', () => {
  it('returns expired: true and runs the full cascade when the RPC reports this call actually transitioned the session', async () => {
    const supabase = makeSupabase({ rpcData: [{ live_session_id: 'session-1' }], cloudflareStreamId: 'cf-123' })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await expireLiveSessionIfDue('session-1')

    expect(result).toEqual({ expired: true })
    expect(supabase.rpc).toHaveBeenCalledWith('expire_overdue_live_sessions', {
      p_live_session_id: 'session-1',
    })
    expect(broadcastSessionEnded).toHaveBeenCalledWith('session-1')
    expect(deleteLiveInput).toHaveBeenCalledWith('cf-123')
  })

  it('returns expired: false and runs NO cascade when the RPC reports an empty result (already expired by another caller, e.g. the cron sweep)', async () => {
    const supabase = makeSupabase({ rpcData: [] })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await expireLiveSessionIfDue('session-1')

    expect(result).toEqual({ expired: false })
    expect(broadcastSessionEnded).not.toHaveBeenCalled()
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })

  it('returns expired: false when the session is genuinely not yet due (server clock disagrees with the client)', async () => {
    const supabase = makeSupabase({ rpcData: [] })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await expireLiveSessionIfDue('session-still-within-limit')

    expect(result).toEqual({ expired: false })
  })
})

describe('expireLiveSessionIfDue — no Cloudflare stream id (pre-Cloudflare-milestone session)', () => {
  it('completes successfully without attempting Cloudflare cleanup', async () => {
    const supabase = makeSupabase({ rpcData: [{ live_session_id: 'session-1' }], cloudflareStreamId: null })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await expireLiveSessionIfDue('session-1')

    expect(result).toEqual({ expired: true })
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })
})

describe('expireLiveSessionIfDue — non-fatal downstream failures', () => {
  it('still returns expired: true even if the broadcast fails — the DB transition already succeeded', async () => {
    const supabase = makeSupabase({ rpcData: [{ live_session_id: 'session-1' }], cloudflareStreamId: null })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.mocked(broadcastSessionEnded).mockRejectedValue(new Error('realtime unavailable'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await expireLiveSessionIfDue('session-1')

    expect(result).toEqual({ expired: true })
  })

  it('still returns expired: true even if Cloudflare cleanup fails', async () => {
    const supabase = makeSupabase({ rpcData: [{ live_session_id: 'session-1' }], cloudflareStreamId: 'cf-123' })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.mocked(deleteLiveInput).mockRejectedValue(new Error('cloudflare down'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await expireLiveSessionIfDue('session-1')

    expect(result).toEqual({ expired: true })
  })

  it('returns expired: false (never throws) if the RPC call itself errors', async () => {
    const supabase = makeSupabase({ rpcError: { message: 'connection lost' } })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await expireLiveSessionIfDue('session-1')

    expect(result).toEqual({ expired: false })
  })
})

describe('expireLiveSessionIfDue — not signed in', () => {
  it('returns expired: false without calling the RPC', async () => {
    const supabase = makeSupabase({ userId: null })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await expireLiveSessionIfDue('session-1')

    expect(result).toEqual({ expired: false })
    expect(supabase.rpc).not.toHaveBeenCalled()
  })
})