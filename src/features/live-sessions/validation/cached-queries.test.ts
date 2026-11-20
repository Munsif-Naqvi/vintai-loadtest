import { describe, it, expect, vi, beforeEach } from 'vitest'
import { REFILL_PAUSE_MS, resetPublicCacheState } from '@/lib/cache/public-cache'

// The shared cache stores JSON. These wrappers return a Set or Map, which
// JSON can't hold, so they cache arrays and rebuild. This stand-in cache
// really serializes, to prove the rebuilt values match the originals.
const next = vi.hoisted(() => {
  const store = new Map<string, string>()
  return {
    store,
    unstable_cache: (load: () => Promise<unknown>, keyParts: string[]) => async () => {
      const key = JSON.stringify(keyParts)
      if (!store.has(key)) store.set(key, JSON.stringify(await load()))
      return JSON.parse(store.get(key)!)
    },
  }
})
vi.mock('next/cache', () => ({ unstable_cache: next.unstable_cache, revalidateTag: vi.fn() }))

const q = vi.hoisted(() => ({
  liveIds: vi.fn(),
  liveByListing: vi.fn(),
  statuses: vi.fn(),
  ratings: vi.fn(),
  publicClient: { marker: 'anon' },
}))
vi.mock('@/lib/cache/public-cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/cache/public-cache')>()),
  publicSupabase: () => q.publicClient,
}))
vi.mock('../queries/get-live-listings', () => ({
  getLiveListingIds: q.liveIds,
  getLiveListingIdsForSessions: vi.fn(),
  getLiveSessionsByListing: q.liveByListing,
}))
vi.mock('../queries/get-supplier-session-statuses', () => ({ fetchSupplierSessionStatuses: q.statuses }))
vi.mock('@/features/reviews/queries/get-reviews', () => ({
  getListingRatings: q.ratings,
  getSupplierRatings: vi.fn(),
  getListingReviews: vi.fn(),
  getSupplierReviews: vi.fn(),
}))

import { getCachedLiveListingIds, getCachedLiveSessionsByListing, getCachedSupplierSessionStatuses } from '../queries/cached'
import { getCachedListingRatings } from '@/features/reviews/queries/cached'

beforeEach(() => {
  resetPublicCacheState()
  next.store.clear()
  for (const fn of [q.liveIds, q.liveByListing, q.statuses, q.ratings]) fn.mockReset()
})

describe('cached Set and Map results survive the JSON cache', () => {
  it('live listing ids come back as the same Set, read once, with the sign-in-free client', async () => {
    q.liveIds.mockResolvedValue(new Set(['l1', 'l2']))

    const first = await getCachedLiveListingIds()
    const second = await getCachedLiveListingIds()

    expect(first).toEqual(new Set(['l1', 'l2']))
    expect(second).toEqual(new Set(['l1', 'l2']))
    expect(q.liveIds).toHaveBeenCalledTimes(1)
    expect(q.liveIds).toHaveBeenCalledWith(q.publicClient)
  })

  it('"nothing live" is cached too (an empty Set is a real answer, not a failure)', async () => {
    q.liveIds.mockResolvedValue(new Set())

    await getCachedLiveListingIds()
    expect(await getCachedLiveListingIds()).toEqual(new Set())
    expect(q.liveIds).toHaveBeenCalledTimes(1)
  })

  it('live sessions by listing come back as the same Map', async () => {
    const map = new Map([['l1', { id: 's1', title: 'Friday drop' }]])
    q.liveByListing.mockResolvedValue(map)

    expect(await getCachedLiveSessionsByListing()).toEqual(map)
  })

  it('supplier session statuses: the Map inside the result is rebuilt; a failure is not cached', async () => {
    const bySupplierId = new Map([['sup-1', { live: null, upcoming: null }]])
    q.statuses.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, bySupplierId })

    expect(await getCachedSupplierSessionStatuses({ supplierId: 'sup-1' })).toEqual({ ok: false })
    // After the refill pause (lib/cache/public-cache.ts, rule 3).
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + REFILL_PAUSE_MS + 1)
    expect(await getCachedSupplierSessionStatuses({ supplierId: 'sup-1' })).toEqual({ ok: true, bySupplierId })
    expect(q.statuses).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('listing ratings come back as the same Map', async () => {
    const ratings = new Map([['l1', { average: 4.5, count: 2 }]])
    q.ratings.mockResolvedValue(ratings)

    expect(await getCachedListingRatings(['l1'])).toEqual(ratings)
  })
})
