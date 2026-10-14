import type { SupabaseClient } from '@supabase/supabase-js'
import type { LiveSession } from '../types'

// Ownership is in the query; RLS (live_sessions_select_own) is the
// backstop. Ordered by soonest scheduled_start_at.
export async function getMyLiveSessions(
  supabase: SupabaseClient,
  supplierId: string
): Promise<LiveSession[]> {
  return (await getMyLiveSessionsResult(supabase, supplierId)).sessions
}

// Same query, but reports a failed request separately so the Live Sessions
// page doesn't present an error as "no sessions".
export async function getMyLiveSessionsResult(
  supabase: SupabaseClient,
  supplierId: string
): Promise<{ sessions: LiveSession[]; failed: boolean }> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('id, title, status, scheduled_start_at, started_at, created_at')
    .eq('supplier_id', supplierId)
    .order('scheduled_start_at', { ascending: false })
  if (error || !data) {
    return { sessions: [], failed: true }
  }

  return { sessions: data as LiveSession[], failed: false }
}