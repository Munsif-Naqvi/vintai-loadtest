import type { SupabaseClient } from '@supabase/supabase-js'
import type { LiveSession } from '../types'

// Ownership is in the query; RLS (live_sessions_select_own) is the
// backstop. Ordered by soonest scheduled_start_at.
export async function getMyLiveSessions(
  supabase: SupabaseClient,
  supplierId: string
): Promise<LiveSession[]> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('id, title, status, scheduled_start_at, started_at, created_at')
    .eq('supplier_id', supplierId)
    .order('scheduled_start_at', { ascending: false })
  if (error) {
    return []
  }

  return data as LiveSession[]
}