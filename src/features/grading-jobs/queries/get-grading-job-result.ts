import type { SupabaseClient } from '@supabase/supabase-js'
import type { GradingJobResult } from '../types'

// Reads the persisted result only — verification_result/verification_reason
// are read back exactly as processGradingJob() wrote them, never
// recomputed here. Relies on the existing grading_jobs_select_own RLS
// policy (no public branch), same reasoning as getOwnedGradingJob().
export async function getGradingJobResult(
  supabase: SupabaseClient,
  gradingJobId: string
): Promise<GradingJobResult | null> {
  const { data, error } = await supabase
    .from('grading_jobs')
    .select(
      'status, observed_grade, assessment_status, confidence, assessment, defects_found, uncertainty_reason, verification_result, verification_reason, failure_reason'
    )
    .eq('id', gradingJobId)
    .single()

  if (error) {
    return null
  }

  return data as GradingJobResult
}