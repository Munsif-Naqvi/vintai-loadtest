import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/lib/cloudflare/stream', () => ({ createLiveInput: vi.fn(), deleteLiveInput: vi.fn() }))
vi.mock('@/features/listings/queries/has-published-listing', () => ({ hasPublishedListing: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { createLiveInput } from '../../../lib/cloudflare/stream'
import { hasPublishedListing } from '../../../features/listings/queries/has-published-listing'
import { goLiveNow } from '../actions/go-live-now'

const VERIFIED_SUPPLIER = {
  id: 'supplier-1',
  role: 'supplier',
  supplier_verification_status: 'Verified',
}

function makeFormData(title = 'My Live Session') {
  const formData = new FormData()
  formData.set('title', title)
  return formData
}

function makeSupabase() {
  const supabase = {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'supplier-1' } } }) },
    from: vi.fn(() => ({
      // insert(...).select('id').single(): the new session's id comes back
      // with the insert (goLiveNowCore returns it as sessionId).
      insert: vi.fn(() => ({
        select: () => ({ single: () => Promise.resolve({ data: { id: 'session-new' }, error: null }) }),
      })),
    })),
  }
  // The Live-session insert goes through the service role; the same mock
  // stands in for both clients.
  vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)
  return supabase
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
  vi.mocked(getProfileById).mockReset()
  vi.mocked(createLiveInput).mockReset()
  vi.mocked(hasPublishedListing).mockReset()
})

describe('goLiveNow — go-live gate', () => {
  it('blocks going live when the supplier has zero published listings, before any Cloudflare call', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(hasPublishedListing).mockResolvedValue(false)

    const result = await goLiveNow(null, makeFormData())

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toContain('at least one published listing')
    }
    expect(createLiveInput).not.toHaveBeenCalled()
  })

  it('allows going live when the supplier has at least one published listing', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase()
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.mocked(hasPublishedListing).mockResolvedValue(true)
    vi.mocked(createLiveInput).mockResolvedValue({
      uid: 'cf-uid-1',
      ingest: { rtmpsUrl: '', rtmpsStreamKey: '', rtmpUrl: '', rtmpStreamKey: '' },
    } as any)

    const result = await goLiveNow(null, makeFormData())

    expect(result.success).toBe(true)
    expect(createLiveInput).toHaveBeenCalled()
  })

  it('the gate check itself is scoped to the calling supplier only', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    const supabase = makeSupabase()
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.mocked(hasPublishedListing).mockResolvedValue(true)
    vi.mocked(createLiveInput).mockResolvedValue({
      uid: 'cf-uid-1',
      ingest: { rtmpsUrl: '', rtmpsStreamKey: '', rtmpUrl: '', rtmpStreamKey: '' },
    } as any)

    await goLiveNow(null, makeFormData())

    expect(hasPublishedListing).toHaveBeenCalledWith(supabase, 'supplier-1')
  })

  it('still rejects an unverified supplier before ever checking for published listings (existing behavior, unaffected)', async () => {
    vi.mocked(getProfileById).mockResolvedValue({
      ...VERIFIED_SUPPLIER,
      supplier_verification_status: 'Pending',
    } as any)
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)

    const result = await goLiveNow(null, makeFormData())

    expect(result.success).toBe(false)
    expect(hasPublishedListing).not.toHaveBeenCalled()
  })
})