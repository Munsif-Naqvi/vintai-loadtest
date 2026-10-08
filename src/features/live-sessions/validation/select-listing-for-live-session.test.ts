import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { selectListingForLiveSession, deselectListingForLiveSession } from '../actions/select-listing-for-live-session'
import { getProfileById } from '../../auth/queries/get-profile-by-id';
import { createLiveInput } from '../../../lib/cloudflare/stream';
import { hasPublishedListing } from '../../listings/queries/has-published-listing';

function makeSupabase(options: { userId?: string | null; insertError?: unknown; deleteError?: unknown } = {}) {
  const insertSpy = vi.fn().mockResolvedValue({ error: options.insertError ?? null })
  let eqCallCount = 0
  const deleteChain: any = {
    eq: () => {
      eqCallCount += 1
      if (eqCallCount >= 2) {
        return Promise.resolve({ error: options.deleteError ?? null })
      }
      return deleteChain
    },
  }

  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: options.userId === null ? null : { id: options.userId ?? 'supplier-1' } },
      }),
    },
    from: vi.fn(() => ({
      insert: insertSpy,
      delete: () => deleteChain,
    })),
    _insert: insertSpy,
  }
}

vi.spyOn(createClient, 'mockReset').mockImplementation(() => {})
vi.spyOn(getProfileById, 'mockReset').mockReset()
vi.spyOn(createLiveInput, 'mockReset').mockReset()
vi.spyOn(hasPublishedListing, 'mockReset').mockReset()

beforeEach(() => {
  vi.spyOn(createClient, 'mockReset').mockReset()
})

describe('selectListingForLiveSession', () => {
  it('inserts a selection row for the given session and listing', async () => {
    const supabase = makeSupabase()
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await selectListingForLiveSession('session-1', 'listing-1')

    expect(result).toEqual({ success: true })
    expect(supabase._insert).toHaveBeenCalledWith({
      live_session_id: 'session-1',
      listing_id: 'listing-1',
    })
  })

  it('rejects when not signed in, without attempting any insert', async () => {
    const supabase = makeSupabase({ userId: null })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await selectListingForLiveSession('session-1', 'listing-1')

    expect(result.success).toBe(false)
    expect(supabase._insert).not.toHaveBeenCalled()
  })

  it('surfaces a generic error when the insert fails (covers not-your-session, not-your-listing, not-Published, or already-selected — RLS/PK is the real enforcement, not this action)', async () => {
    const supabase = makeSupabase({ insertError: { message: 'row level security violation' } })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await selectListingForLiveSession('session-1', 'someone-elses-listing')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).not.toContain('row level security')
    }
  })
})

describe('deselectListingForLiveSession', () => {
  it('removes a selection row for the given session and listing', async () => {
    const supabase = makeSupabase()
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await deselectListingForLiveSession('session-1', 'listing-1')

    expect(result).toEqual({ success: true })
  })

  it('rejects when not signed in', async () => {
    const supabase = makeSupabase({ userId: null })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await deselectListingForLiveSession('session-1', 'listing-1')

    expect(result.success).toBe(false)
  })

  it('surfaces a generic error when the delete fails (e.g. not your session)', async () => {
    const supabase = makeSupabase({ deleteError: { message: 'row level security violation' } })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await deselectListingForLiveSession('someone-elses-session', 'listing-1')

    expect(result.success).toBe(false)
  })
})