import { describe, it, expect, vi, beforeEach } from 'vitest'
import { deriveWatchAvailability } from '../broadcast-lifecycle'

const m = vi.hoisted(() => ({
  session: vi.fn(),
  active: vi.fn(),
  playback: vi.fn(),
  upcoming: vi.fn(),
  listing: vi.fn(),
}))
vi.mock('@/lib/cache/public-cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/cache/public-cache')>()),
  publicSupabase: () => ({ marker: 'anon' }),
}))
vi.mock('@/features/presentations/queries/get-presenting-context', () => ({ getPublicLiveSession: m.session, getActivePresentation: m.active }))
vi.mock('../queries/get-public-live-playback-info', () => ({ getPublicLivePlaybackInfo: m.playback }))
vi.mock('../queries/get-upcoming-listings-for-live-session', () => ({ getUpcomingListingsForLiveSession: m.upcoming }))
vi.mock('@/features/listings/queries/get-published-listing-by-id', () => ({ getPublishedListingById: m.listing }))

import { isCacheableWatchPageData, loadWatchPageData } from '../queries/cached'

const NOW = Date.parse('2026-11-20T10:00:00Z')
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString()
const liveSession = (over = {}) => ({
  id: 's1',
  title: 'Friday drop',
  status: 'Live' as const,
  scheduled_start_at: null,
  started_at: iso(20 * 60_000),
  broadcast_started_at: iso(19 * 60_000),
  broadcast_last_seen_at: iso(10 * 60_000), // as a cached copy could hold
  startup_extended_at: null,
  ...over,
})

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset()
})

describe('watch page availability from cached data', () => {
  it('ignores the heartbeat time: a cached, old-looking heartbeat is never "reconnecting" or "unavailable"', () => {
    expect(deriveWatchAvailability(liveSession(), NOW)).toBe('live')
  })

  it('still applies the fixed deadlines: the 60-minute cap and the startup window', () => {
    expect(deriveWatchAvailability(liveSession({ broadcast_started_at: iso(61 * 60_000) }), NOW)).toBe('unavailable')
    expect(deriveWatchAvailability(liveSession({ started_at: iso(60_000), broadcast_started_at: null, broadcast_last_seen_at: null }), NOW)).toBe('starting_soon')
    expect(deriveWatchAvailability(liveSession({ started_at: iso(4 * 60_000), broadcast_started_at: null, broadcast_last_seen_at: null }), NOW)).toBe('unavailable')
    expect(deriveWatchAvailability(liveSession({ status: 'Ended' }), NOW)).toBe('unavailable')
  })
})

describe('what one session\'s watch data holds, and what is shared', () => {
  it('a live session: session, current item and its details, upcoming list and playback, all read with the sign-in-free client', async () => {
    m.session.mockResolvedValue(liveSession())
    m.active.mockResolvedValue({ id: 'p1', listing_id: 'l1' })
    m.playback.mockResolvedValue({ status: 'ready', webRtcPlaybackUrl: 'https://whep' })
    m.upcoming.mockResolvedValue([{ id: 'l2' }])
    m.listing.mockResolvedValue({ id: 'l1', title: 'Jackets' })

    const data = await loadWatchPageData('s1')

    expect(data).toEqual({
      session: liveSession(),
      live: {
        activePresentation: { id: 'p1', listing_id: 'l1' },
        listing: { id: 'l1', title: 'Jackets' },
        upcoming: [{ id: 'l2' }],
        playback: { status: 'ready', webRtcPlaybackUrl: 'https://whep' },
      },
    })
    for (const f of [m.session, m.active, m.playback, m.upcoming, m.listing]) expect(f.mock.calls[0][0]).toEqual({ marker: 'anon' })
    expect(isCacheableWatchPageData(data)).toBe(true)
  })

  it('a scheduled session reads only the session', async () => {
    m.session.mockResolvedValue(liveSession({ status: 'Scheduled' }))

    expect(await loadWatchPageData('s1')).toMatchObject({ live: null })
    expect(m.active).not.toHaveBeenCalled()
    expect(m.playback).not.toHaveBeenCalled()
  })

  it('never cached: a missing session (so one that just went live is not shown missing) or a failed Cloudflare lookup', async () => {
    m.session.mockResolvedValue(null)
    const missing = await loadWatchPageData('nope')
    expect(missing).toBeNull()
    expect(isCacheableWatchPageData(missing)).toBe(false)

    m.session.mockResolvedValue(liveSession())
    m.active.mockResolvedValue(null)
    m.playback.mockResolvedValue({ status: 'cloudflare_error' })
    m.upcoming.mockResolvedValue([])
    expect(isCacheableWatchPageData(await loadWatchPageData('s1'))).toBe(false)
  })
})
