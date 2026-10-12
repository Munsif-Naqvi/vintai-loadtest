import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('../queries/get-upcoming-listings-for-live-session', () => ({ getUpcomingListingsForLiveSession: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { getUpcomingListingsForLiveSession } from '../queries/get-upcoming-listings-for-live-session'
import { getUpcomingListingsForLiveSessionAction } from '../actions/get-upcoming-listings-action'

beforeEach(() => {
  vi.mocked(createClient).mockReset()
  vi.mocked(getUpcomingListingsForLiveSession).mockReset()
})

describe('getUpcomingListingsForLiveSessionAction', () => {
  it('delegates to getUpcomingListingsForLiveSession with a fresh server client and the given session id', async () => {
    const supabase = {}
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    const listings = [{ id: 'listing-1' }]
    vi.mocked(getUpcomingListingsForLiveSession).mockResolvedValue(listings as any)

    const result = await getUpcomingListingsForLiveSessionAction('session-1')

    expect(getUpcomingListingsForLiveSession).toHaveBeenCalledWith(supabase, 'session-1')
    expect(result).toEqual(listings)
  })
})