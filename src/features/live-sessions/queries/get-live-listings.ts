import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchPublicLiveSessions, type PublicLiveSessionSummary } from './get-public-live-sessions'

// "Live now" on listings: a listing counts while it is the active
// presentation (ended_at IS NULL) of a session whose video is actually up
// (availability 'live', not starting soon or reconnecting).
//
// Decoration only: any failure yields "nothing live" rather than an error,
// so a listing page never fails because live state couldn't be read.
// Public RLS (presentations_select_public) already limits rows to
// Scheduled/Live sessions.

function liveSessionIds(sessions: PublicLiveSessionSummary[]): string[] {
  return sessions.filter((session) => session.availability === 'live').map((session) => session.id)
}

// For pages that already fetched the live sessions (the homepage).
export async function getLiveListingIdsForSessions(
  supabase: SupabaseClient,
  sessions: PublicLiveSessionSummary[]
): Promise<Set<string>> {
  const ids = liveSessionIds(sessions)
  if (ids.length === 0) return new Set()

  const { data, error } = await supabase
    .from('presentations')
    .select('listing_id')
    .in('live_session_id', ids)
    .is('ended_at', null)

  if (error || !data) return new Set()
  return new Set((data as { listing_id: string }[]).map((row) => row.listing_id))
}

export async function getLiveListingIds(supabase: SupabaseClient, nowMs: number = Date.now()): Promise<Set<string>> {
  const result = await fetchPublicLiveSessions(supabase, nowMs)
  return result.ok ? getLiveListingIdsForSessions(supabase, result.sessions) : new Set()
}

export interface LiveSessionPresentingListing {
  id: string
  title: string
}

// The live session presenting this listing right now, or null.
export async function getLiveSessionPresentingListing(
  supabase: SupabaseClient,
  listingId: string,
  nowMs: number = Date.now()
): Promise<LiveSessionPresentingListing | null> {
  const result = await fetchPublicLiveSessions(supabase, nowMs)
  if (!result.ok) return null

  const live = result.sessions.filter((session) => session.availability === 'live')
  if (live.length === 0) return null

  const { data, error } = await supabase
    .from('presentations')
    .select('live_session_id')
    .eq('listing_id', listingId)
    .in(
      'live_session_id',
      live.map((session) => session.id)
    )
    .is('ended_at', null)
    .limit(1)

  if (error || !data || data.length === 0) return null

  const sessionId = (data[0] as { live_session_id: string }).live_session_id
  const session = live.find((candidate) => candidate.id === sessionId)
  return session ? { id: session.id, title: session.title } : null
}

// Every listing presented live right now, with the session presenting it,
// from one sessions read and one presentations read. For pages that need
// both a listing's live banner and "Live now" flags on other cards (the
// listing page), instead of fetching the live sessions twice.
export async function getLiveSessionsByListing(
  supabase: SupabaseClient,
  nowMs: number = Date.now()
): Promise<Map<string, LiveSessionPresentingListing>> {
  const result = await fetchPublicLiveSessions(supabase, nowMs)
  if (!result.ok) return new Map()

  const live = result.sessions.filter((session) => session.availability === 'live')
  if (live.length === 0) return new Map()

  const { data, error } = await supabase
    .from('presentations')
    .select('listing_id, live_session_id')
    .in(
      'live_session_id',
      live.map((session) => session.id)
    )
    .is('ended_at', null)

  if (error || !data) return new Map()

  const byListing = new Map<string, LiveSessionPresentingListing>()
  for (const row of data as { listing_id: string; live_session_id: string }[]) {
    const session = live.find((candidate) => candidate.id === row.live_session_id)
    if (session && !byListing.has(row.listing_id)) byListing.set(row.listing_id, { id: session.id, title: session.title })
  }
  return byListing
}
