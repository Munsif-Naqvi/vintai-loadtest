import type { SupabaseClient } from '@supabase/supabase-js'
import type { GradingJobResult } from '../types'

// Persisted result, never recomputed. Scoped by grading_jobs_select_own RLS.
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