import type { SupabaseClient } from '@supabase/supabase-js'

// Ownership-scoped by RLS (no public-read policy).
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