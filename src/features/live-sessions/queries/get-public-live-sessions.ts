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