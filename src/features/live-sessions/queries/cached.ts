import { cachePublic, liveSessionTag, PUBLIC_TAGS, publicSupabase } from '@/lib/cache/public-cache'
import { getActivePresentation, getPublicLiveSession, type PublicLiveSession } from '@/features/presentations/queries/get-presenting-context'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import type { PublicListing } from '@/features/listings/types'
import { getPublicLivePlaybackInfo } from './get-public-live-playback-info'
import type { LivePlaybackInfo } from './get-live-playback-info'
import { getUpcomingListingsForLiveSession, type UpcomingListing } from './get-upcoming-listings-for-live-session'
import { getRoomViewerCounts } from '@/lib/live-rooms/client'
import { getLiveListingIds, getLiveListingIdsForSessions, getLiveSessionsByListing, type LiveSessionPresentingListing } from './get-live-listings'
import { getLiveSessionsWithPresenting } from './get-live-sessions-with-presenting'
import {
  fetchPublicLiveSessions,
  fetchPublicUpcomingLiveSessions,
  type PublicLiveSessionSummary,
} from './get-public-live-sessions'
import {
  fetchSupplierSessionStatuses,
  type SupplierSessionStatus,
  type SupplierSessionStatusesResult,
} from './get-supplier-session-statuses'

// Cached, sign-in-free versions of the public live-session queries used by
// the browsing pages (see lib/cache/public-cache.ts). Refreshed instantly by
// PUBLIC_TAGS.live when a session is scheduled, goes live, presents, ends or
// is expired by the app; a session the pg_cron sweep expires drops off
// within the 60 s backstop.
//
// Timing-dependent answers ("starting soon", "reconnecting") are worked out
// when the entry is filled, so they can lag by up to that backstop too.
// The watch page's own data is cached per session: getCachedWatchPageData.

const LIVE = [PUBLIC_TAGS.live] as const

export function getCachedPublicLiveSessions() {
  return cachePublic('public-live-sessions', [], LIVE, () => fetchPublicLiveSessions(publicSupabase()))
}

export function getCachedPublicUpcomingLiveSessions() {
  return cachePublic('public-upcoming-live-sessions', [], LIVE, () => fetchPublicUpcomingLiveSessions(publicSupabase()))
}

export function getCachedLiveSessionsWithPresenting(sessions: PublicLiveSessionSummary[]) {
  return cachePublic('live-sessions-with-presenting', [sessions], [PUBLIC_TAGS.live, PUBLIC_TAGS.listings], () =>
    getLiveSessionsWithPresenting(publicSupabase(), sessions)
  )
}

// The originals below return a Set or Map, which the cache can't store: the
// ids or entries are cached inside an object (so "nothing live" is cached
// too) and the Set or Map rebuilt.

export async function getCachedLiveListingIdsForSessions(sessions: PublicLiveSessionSummary[]): Promise<Set<string>> {
  const cached = await cachePublic('live-listing-ids-for-sessions', [sessions], LIVE, async () => ({
    ids: [...(await getLiveListingIdsForSessions(publicSupabase(), sessions))],
  }))
  return new Set(cached.ids)
}

export async function getCachedLiveListingIds(): Promise<Set<string>> {
  const cached = await cachePublic('live-listing-ids', [], LIVE, async () => ({
    ids: [...(await getLiveListingIds(publicSupabase()))],
  }))
  return new Set(cached.ids)
}

export async function getCachedLiveSessionsByListing(): Promise<Map<string, LiveSessionPresentingListing>> {
  const cached = await cachePublic('live-sessions-by-listing', [], [PUBLIC_TAGS.live, PUBLIC_TAGS.listings], async () => ({
    entries: [...(await getLiveSessionsByListing(publicSupabase())).entries()],
  }))
  return new Map(cached.entries)
}

export async function getCachedSupplierSessionStatuses(
  input: { supplierId?: string | null } = {}
): Promise<SupplierSessionStatusesResult> {
  const supplierId = input.supplierId ?? null
  const cached = await cachePublic('supplier-session-statuses', [supplierId], LIVE, async () => {
    const result = await fetchSupplierSessionStatuses(publicSupabase(), { supplierId })
    return result.ok ? { ok: true as const, entries: [...result.bySupplierId.entries()] } : { ok: false as const }
  })
  return cached.ok ? { ok: true, bySupplierId: new Map<string, SupplierSessionStatus>(cached.entries) } : { ok: false }
}

// Viewer counts for discovery cards, from the live rooms in one request,
// shared by every visitor for up to a minute: a page view never wakes the
// rooms (each would otherwise be woken by every visitor's page load).
// Session ids are sorted so the same set of cards shares one entry.
export async function getCachedRoomViewerCounts(sessionIds: string[]): Promise<Record<string, number>> {
  if (sessionIds.length === 0) return {}
  const ids = [...new Set(sessionIds)].sort()
  const cached = await cachePublic('room-viewer-counts', [ids], LIVE, async () => {
    const counts = await getRoomViewerCounts(ids)
    return counts ? { ok: true as const, counts } : { ok: false as const }
  })
  return cached.ok ? cached.counts : {}
}

// Adds each session's viewer count (cached as above) for its card.
export async function withViewerCounts<T extends { id: string }>(sessions: T[]): Promise<(T & { viewerCount: number | null })[]> {
  const counts = await getCachedRoomViewerCounts(sessions.map((session) => session.id))
  return sessions.map((session) => ({ ...session, viewerCount: counts[session.id] ?? null }))
}

// Everything the watch page shows that is the same for every viewer of a
// session: read once per session, not once per viewer (a popular session's
// viewers arriving together otherwise ran ~6 queries each and queued
// Supabase up; load test 2026-11-20). Kept until a write for this session
// refreshes liveSessionTag(id), a listing write refreshes listings, or the
// 60 s backstop.
//
// What the page must not take from here: anything that changes on its own
// between writes. Only broadcast_last_seen_at does (every heartbeat), so
// the page ignores it (watchAvailability). A slightly old copy is harmless
// otherwise: the page connects to the session's live room at once, and the
// room's first message carries the current item and upcoming list.
export interface WatchPageData {
  session: PublicLiveSession
  // Only for a Live session; null otherwise.
  live: {
    activePresentation: { id: string; listing_id: string } | null
    listing: PublicListing | null
    upcoming: UpcomingListing[]
    playback: LivePlaybackInfo
  } | null
}

// Not cached: a missing session (each visit checks again, so a session that
// just went live is never shown as missing) or a failed Cloudflare lookup.
export function isCacheableWatchPageData(data: WatchPageData | null): boolean {
  return data !== null && data.live?.playback.status !== 'cloudflare_error'
}

export async function loadWatchPageData(sessionId: string): Promise<WatchPageData | null> {
  const supabase = publicSupabase()
  const session = await getPublicLiveSession(supabase, sessionId)
  if (!session) return null
  if (session.status !== 'Live') return { session, live: null }

  const [activePresentation, playback, upcoming] = await Promise.all([
    getActivePresentation(supabase, sessionId),
    getPublicLivePlaybackInfo(supabase, sessionId),
    getUpcomingListingsForLiveSession(supabase, sessionId),
  ])
  const listing = activePresentation ? await getPublishedListingById(supabase, activePresentation.listing_id) : null
  return { session, live: { activePresentation, listing, upcoming, playback } }
}

export function getCachedWatchPageData(sessionId: string): Promise<WatchPageData | null> {
  return cachePublic(
    'watch-page',
    [sessionId],
    [liveSessionTag(sessionId), PUBLIC_TAGS.listings],
    () => loadWatchPageData(sessionId),
    isCacheableWatchPageData
  )
}
