import type { SupabaseClient } from '@supabase/supabase-js'
import { deriveBuyerAvailability, type BroadcastTiming, type BuyerBroadcastAvailability } from '../broadcast-lifecycle'

export interface PublicLiveSessionSummary {
  id: string
  title: string
  // 2026-10-12: a Live session status alone doesn't mean video is up.
  // Only sessions inside their startup window ('starting_soon'), actively
  // broadcasting ('live'), or inside their reconnection window
  // ('reconnecting') are returned; anything else is left out even before
  // the expiry sweep has caught up with it.
  availability: Exclude<BuyerBroadcastAvailability, 'unavailable'>
}

// Live only: Scheduled sessions have nothing to watch yet. RLS
// (live_sessions_select_public) remains the access control.
export async function getPublicLiveSessions(
  supabase: SupabaseClient,
  nowMs: number = Date.now()
): Promise<PublicLiveSessionSummary[]> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('id, title, status, started_at, broadcast_started_at, broadcast_last_seen_at, startup_extended_at')
    .eq('status', 'Live')
    .order('started_at', { ascending: false })

  if (error || !data) {
    return []
  }

  return (data as (BroadcastTiming & { id: string; title: string })[]).flatMap((session) => {
    const availability = deriveBuyerAvailability(session, nowMs)
    return availability === 'unavailable' ? [] : [{ id: session.id, title: session.title, availability }]
  })
}

export interface PublicUpcomingLiveSessionSummary {
  id: string
  title: string
  scheduled_start_at: string
}

// Scheduled sessions for the discovery page's "Upcoming" section.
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