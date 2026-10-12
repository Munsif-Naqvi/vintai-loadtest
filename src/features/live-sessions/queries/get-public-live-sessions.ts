import type { SupabaseClient } from '@supabase/supabase-js'

export interface PublicLiveSessionSummary {
  id: string
  title: string
}

// Live only: Scheduled sessions have nothing to watch yet. RLS
// (live_sessions_select_public) remains the access control.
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