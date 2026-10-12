import type { SupabaseClient } from '@supabase/supabase-js'

export interface OwnedGradingJob {
  id: string
  status: 'Pending' | 'Processing' | 'Completed' | 'Failed'
  live_session_id: string
  presentation_id: string
}

// grading_jobs has no public-read policy, so a successful read proves
// ownership. live_session_id comes through the embedded presentation so
// the page can link back without a second query.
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