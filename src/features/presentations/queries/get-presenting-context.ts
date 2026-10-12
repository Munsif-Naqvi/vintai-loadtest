import type { SupabaseClient } from '@supabase/supabase-js'

// Ownership is expressed in the queries (.eq('supplier_id', ...)).

export interface OwnedLiveSession {
  id: string
  title: string
  status: 'Scheduled' | 'Live' | 'Ended' | 'Expired'
  // Broadcast timing for the workspace countdowns and the expiry reason
  // (see broadcast-lifecycle.ts). The server is the actual authority.
  started_at: string | null
  ended_at: string | null
  broadcast_started_at: string | null
  broadcast_last_seen_at: string | null
  startup_extended_at: string | null
}

// Confirms the session belongs to this supplier.
export async function getOwnedLiveSession(
  supabase: SupabaseClient,
  liveSessionId: string,
  supplierId: string
): Promise<OwnedLiveSession | null> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('id, title, status, started_at, ended_at, broadcast_started_at, broadcast_last_seen_at, startup_extended_at')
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

// Active = ended_at IS NULL (a partial unique index allows at most one).
// .limit(1) so "none" resolves to null instead of an error.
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
  // Lets the watch page tell viewers when a Scheduled session starts.
  scheduled_start_at: string
  // 2026-10-12: broadcast timing, so the watch page can tell an actual
  // broadcast apart from a session that's merely activated.
  started_at: string | null
  broadcast_started_at: string | null
  broadcast_last_seen_at: string | null
  startup_extended_at: string | null
}

// Public counterpart of getOwnedLiveSession, scoped by
// live_sessions_select_public RLS; ended sessions resolve to null.
export async function getPublicLiveSession(
  supabase: SupabaseClient,
  liveSessionId: string
): Promise<PublicLiveSession | null> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('id, title, status, scheduled_start_at, started_at, broadcast_started_at, broadcast_last_seen_at, startup_extended_at')
    .eq('id', liveSessionId)
    .single()

  if (error) {
    return null
  }

  return data as PublicLiveSession
}