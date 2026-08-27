import type { SupabaseClient } from '@supabase/supabase-js'

export interface PublicLiveSessionSummary {
  id: string
  title: string
}

// Reuses live_sessions_select_public (status in Scheduled, Live) as-is —
// no new RLS, no new table. Deliberately narrower than what that policy
// permits: this queries status = 'Live' only, not Scheduled, since a
// scheduled-but-not-yet-started session has no video to watch. That's an
// application-level UX choice layered on top of the RLS boundary, not a
// security relaxation or restriction — RLS remains the actual access
// control either way.
//
// Intentionally minimal per the milestone's explicit scope note: no
// search, no filtering by category/supplier, no pagination — "the
// simplest reseller-facing way to see currently available public Live
// sessions," not a discovery/recommendation system.
export async function getPublicLiveSessions(
  supabase: SupabaseClient
): Promise<PublicLiveSessionSummary[]> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('id, title')
    .eq('status', 'Live')
    .order('started_at', { ascending: false })

  if (error) {
    return []
  }

  return data as PublicLiveSessionSummary[]
}

export interface PublicUpcomingLiveSessionSummary {
  id: string
  title: string
  scheduled_start_at: string
}

// Sibling of getPublicLiveSessions, added for the Live Discovery UI
// migration: the wireframe's "Upcoming" section reflects a real,
// publicly-selectable slice of live_sessions_select_public (status =
// 'Scheduled') that the original discovery page's query simply never
// queried. No new RLS, no new table, no change to the Live query above —
// same public-read pattern, same minimal column set, just the other
// status value that policy already permits.
export async function getPublicUpcomingLiveSessions(
  supabase: SupabaseClient
): Promise<PublicUpcomingLiveSessionSummary[]> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('id, title, scheduled_start_at')
    .eq('status', 'Scheduled')
    .order('scheduled_start_at', { ascending: true })

  if (error) {
    return []
  }

  return data as PublicUpcomingLiveSessionSummary[]
}