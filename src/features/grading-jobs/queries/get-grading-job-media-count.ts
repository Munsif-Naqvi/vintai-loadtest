import type { SupabaseClient } from '@supabase/supabase-js'

// Same reasoning as getOwnedGradingJob(): grading_job_media_select_own
// has no public-read branch, so this count is already ownership-scoped
// by RLS.
export async function getGradingJobMediaCount(
  supabase: SupabaseClient,
  gradingJobId: string
): Promise<number> {
  const { count, error } = await supabase
    .from('grading_job_media')
    .select('id', { count: 'exact', head: true })
    .eq('grading_job_id', gradingJobId)

  if (error) {
    return 0
  }

  return count ?? 0
}