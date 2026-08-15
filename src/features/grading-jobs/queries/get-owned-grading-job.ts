import type { SupabaseClient } from '@supabase/supabase-js'

export interface OwnedGradingJob {
  id: string
  status: 'Pending' | 'Processing' | 'Completed' | 'Failed'
  live_session_id: string
  presentation_id: string
}

// grading_jobs_select_own has no public-read branch (unlike
// live_sessions/listings, which have both an owner policy and a public
// policy). A successful read here therefore already proves the caller
// owns this grading job, via the chain
// grading_job -> presentation -> live_session -> supplier_id — no
// separate explicit ownership condition is needed in this query the way
// present_listing()/create_grading_job() needed one for tables that also
// have public visibility.
//
// live_session_id is pulled through the embedded presentations relation
// (grading_jobs.presentation_id -> presentations.id -> live_session_id)
// so the caller (the grading page) can link back to the present page
// without a second query. presentations' own RLS (presentations_select_own)
// still applies to this embedded read.
export async function getOwnedGradingJob(
  supabase: SupabaseClient,
  gradingJobId: string
): Promise<OwnedGradingJob | null> {
  const { data, error } = await supabase
    .from('grading_jobs')
    .select('id, status, presentation_id, presentations(live_session_id)')
    .eq('id', gradingJobId)
    .single()

  if (error || !data) {
    return null
  }

  const presentation = data.presentations as unknown as { live_session_id: string } | null

  if (!presentation) {
    return null
  }

  return {
    id: data.id,
    status: data.status,
    live_session_id: presentation.live_session_id,
    presentation_id: data.presentation_id,
  } as OwnedGradingJob
}