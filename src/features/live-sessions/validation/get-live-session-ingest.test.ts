import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/lib/cloudflare/stream', () => ({ getLiveInput: vi.fn() }))

import { getLiveInput as getLiveInputReal } from '@/lib/cloudflare/stream'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getLiveInput } from '@/lib/cloudflare/stream'
import { getLiveSessionIngest } from '../queries/get-live-session-ingest'

const VERIFIED_SUPPLIER = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }

function makeSupabase(selectResult: { data: unknown; error: unknown }) {
  const auth = { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'supplier-1' } } }) }
  const chain: any = {
    eq: () => chain,
    single: () => Promise.resolve(selectResult),
  }
  const from = vi.fn(() => ({ select: () => chain }))
  return { auth, from }
}

beforeEach(() => {
  vi.mocked(getProfileById).mockReset()
  vi.mocked(getLiveInput).mockReset()
})

describe('getLiveSessionIngest — ownership boundary', () => {
  it('returns broadcast details for the supplier\'s own Live session', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getLiveInput).mockResolvedValue({
      uid: 'cf-uid-1',
      ingest: {
        rtmpsUrl: 'rtmps://x', rtmpsStreamKey: 'k1', rtmpUrl: 'rtmp://x', rtmpStreamKey: 'k1r',
      },
    } as any)

    const supabase = makeSupabase({ data: { cloudflare_stream_id: 'cf-uid-1' }, error: null })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getLiveSessionIngest('session-1', null, new FormData())

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.ingest.rtmpsStreamKey).toBe('k1')
    }
  })

  it('does not fetch Cloudflare details for a session belonging to another supplier', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)

    // Ownership condition means the select finds nothing for a session
    // that isn't this supplier's own — same as every other action.
    const supabase = makeSupabase({ data: null, error: { message: 'not found' } })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getLiveSessionIngest('someone-elses-session', null, new FormData())

    expect(result.success).toBe(false)
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('rejects a non-Live session (e.g. Ended) even if owned', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)

    // status='Live' is part of the query condition, so an Ended session
    // simply produces no matching row.
    const supabase = makeSupabase({ data: null, error: { message: 'not found' } })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getLiveSessionIngest('ended-session', null, new FormData())

    expect(result.success).toBe(false)
    expect(getLiveInput).not.toHaveBeenCalled()
  })
})