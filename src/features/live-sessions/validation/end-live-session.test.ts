import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/lib/cloudflare/stream', () => ({ deleteLiveInput: vi.fn() }))
vi.mock('../realtime/broadcast-session-ended', () => ({ broadcastSessionEnded: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(),  revalidateTag: vi.fn(), }))

import { createClient } from '../../../lib/supabase/server'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { deleteLiveInput } from '../../../lib/cloudflare/stream'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'
import { endLiveSession } from '../actions/end-live-session'

const VERIFIED_SUPPLIER = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }

function makeSupabase(options: {
  ended?: boolean
  rpcError?: unknown
  cloudflareStreamId?: string | null
}) {
  const auth = { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'supplier-1' } } }) }
  const rpc = vi.fn().mockResolvedValue({
    data: options.rpcError ? null : [{ ended: options.ended ?? true }],
    error: options.rpcError ?? null,
  })
  const singleChain = {
    eq: () => singleChain,
    single: () =>
      Promise.resolve({ data: { cloudflare_stream_id: options.cloudflareStreamId ?? null } }),
  }
  const from = vi.fn(() => ({ select: () => singleChain }))
  return { auth, rpc, from }
}

beforeEach(() => {
  vi.mocked(getProfileById).mockReset()
  vi.mocked(deleteLiveInput).mockReset()
  vi.mocked(broadcastSessionEnded).mockReset()
})

describe('endLiveSession — session-ended broadcast wiring (Milestone E)', () => {
  it('broadcasts session_ended after the DB transition succeeds', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase({ ended: true })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.mocked(broadcastSessionEnded).mockResolvedValue(undefined)

    const result = await endLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(true)
    expect(broadcastSessionEnded).toHaveBeenCalledWith('session-1')
  })

  it('does NOT broadcast if the DB transition failed (session not Live/not owned/nonexistent)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase({ ended: false })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await endLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(broadcastSessionEnded).not.toHaveBeenCalled()
  })

  it('a broadcast failure does not affect the action\'s own success response', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase({ ended: true })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.mocked(broadcastSessionEnded).mockRejectedValue(new Error('realtime unreachable'))

    const result = await endLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(true)
  })

  it('still performs Cloudflare cleanup alongside the broadcast (existing behavior, unchanged)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase({ ended: true, cloudflareStreamId: 'cf-uid-1' })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.mocked(deleteLiveInput).mockResolvedValue(undefined)
    vi.mocked(broadcastSessionEnded).mockResolvedValue(undefined)

    const result = await endLiveSession('session-1', null, new FormData())

    expect(deleteLiveInput).toHaveBeenCalledWith('cf-uid-1')
    expect(broadcastSessionEnded).toHaveBeenCalledWith('session-1')
    expect(result).toEqual({ success: true })
  })
})