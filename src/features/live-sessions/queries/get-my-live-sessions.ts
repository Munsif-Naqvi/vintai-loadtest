import type { SupabaseClient } from '@supabase/supabase-js'
import type { LiveSession } from '../types'

// Mirrors src/features/listings/queries/get-my-listings.ts exactly:
// accepts an already-created Supabase client and the relevant ID, no
// Next.js coupling. Ownership is expressed directly in the query
// (.eq('supplier_id', supplierId)) — never fetches all sessions and
// filters client-side. RLS (live_sessions_select_own) remains the final
// backstop.
//
// Ordering: soonest scheduled_start_at first. This naturally surfaces
// near-term upcoming sessions ahead of far-future or past ones without a
// bucketed "upcoming vs historical" sort, matching the project's existing
// preference for the simplest consistent ordering over more elaborate
// sorting logic.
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