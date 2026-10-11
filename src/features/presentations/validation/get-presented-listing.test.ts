import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/listings/queries/get-published-listing-by-id', () => ({ getPublishedListingById: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { getPublishedListingById } from '../../../features/listings/queries/get-published-listing-by-id'
import { getPresentedListingDetails } from '../actions/get-presented-listing'

beforeEach(() => {
  vi.mocked(getPublishedListingById).mockReset()
})

describe('getPresentedListingDetails', () => {
  it('delegates to getPublishedListingById with the given listingId', async () => {
    const supabase = {}
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    const listing = { id: 'listing-1', title: 'Denim Bale' }
    vi.mocked(getPublishedListingById).mockResolvedValue(listing as any)

    const result = await getPresentedListingDetails('listing-1')

    expect(getPublishedListingById).toHaveBeenCalledWith(supabase, 'listing-1')
    expect(result).toEqual(listing)
  })

  it('returns null when the listing is not found/not published (existing query behavior, unchanged)', async () => {
    vi.mocked(createClient).mockResolvedValue({} as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(null)

    const result = await getPresentedListingDetails('nonexistent')

    expect(result).toBeNull()
  })
})