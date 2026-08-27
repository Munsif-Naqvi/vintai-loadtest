import type { SupabaseClient } from '@supabase/supabase-js'

// Both queries follow the same pattern as getListingForEdit()/
// getMyLiveSessions(): accept an already-created client, express
// ownership directly in the query (.eq('supplier_id', ...)), no Next.js
// coupling.

export interface OwnedLiveSession {
  id: string
  title: string
  status: 'Scheduled' | 'Live' | 'Ended' | 'Expired'
  // Needed for the client-side countdown display (LiveSessionCountdown)
  // — the deadline is started_at + 60 minutes, never scheduled_start_at.
  // The countdown is informational only; expire_overdue_live_sessions()
  // and the boundary checks in present_listing()/create_grading_job()
  // are the actual authority, both computed from this same column
  // server-side.
  started_at: string | null
}

// Ownership-checked lookup for the "present" page: confirms the session
// belongs to this supplier before anything else is fetched or rendered.
export async function getOwnedLiveSession(
  supabase: SupabaseClient,
  liveSessionId: string,
  supplierId: string
): Promise<OwnedLiveSession | null> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('id, title, status, started_at')
    .eq('id', liveSessionId)
    .eq('supplier_id', supplierId)
    .single()

  if (error) {
    return null
  }

  return data as OwnedLiveSession
}

export interface ActivePresentation {
  id: string
  listing_id: string
}

// The active Presentation for a session is derived from ended_at IS NULL
// — there is no status column and no current_presentation_id anywhere.
// Uses .limit(1) rather than .single() so zero rows (no active
// presentation) resolves to null instead of a query error; the one-active-
// per-session invariant (partial unique index) guarantees at most one row
// could match anyway.
export async function getActivePresentation(
  supabase: SupabaseClient,
  liveSessionId: string
): Promise<ActivePresentation | null> {
  const { data, error } = await supabase
    .from('presentations')
    .select('id, listing_id')
    .eq('live_session_id', liveSessionId)
    .is('ended_at', null)
    .limit(1)

  if (error || !data || data.length === 0) {
    return null
  }

  return data[0] as ActivePresentation
}

export interface PublicLiveSession {
  id: string
  title: string
  status: 'Scheduled' | 'Live' | 'Ended' | 'Expired'
  // Added for the Live Viewer UI migration (Stage 9): lets the watch
  // page honestly tell a viewer who lands on a not-yet-started session
  // *when* it's due to start, using real data already on the row —
  // rather than a single generic "not available" message for every
  // non-Live status. Still no new column, no new RLS: this is the exact
  // same publicly-selectable row the query already fetched.
  scheduled_start_at: string
}

// Sibling of getOwnedLiveSession, for the public/viewer page (Milestone
// D). Relies on the existing live_sessions_select_public RLS policy
// (status in Scheduled/Live) for visibility scoping instead of an
// ownership check — a session that has since Ended/Expired will
// correctly resolve to null here, the same way it would be invisible to
// an anonymous SELECT under that policy.
export async function getPublicLiveSession(
  supabase: SupabaseClient,
  liveSessionId: string
): Promise<PublicLiveSession | null> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('id, title, status, scheduled_start_at')
    .eq('id', liveSessionId)
    .single()

  if (error) {
    return null
  }

  return data as PublicLiveSession
}