import type { GradingJobResult } from '@/features/grading-jobs/types'

// The grading result fields a mobile response may carry: the persisted
// result as viewers already see it, never the raw row (no raw AI
// response, model or prompt version).
export function serializeGradingResult(result: GradingJobResult) {
  return {
    status: result.status,
    observed_grade: result.observed_grade,
    assessment_status: result.assessment_status,
    confidence: result.confidence,
    assessment: result.assessment,
    defects_found: result.defects_found,
    uncertainty_reason: result.uncertainty_reason,
    verification_result: result.verification_result,
    verification_reason: result.verification_reason,
    failure_reason: result.failure_reason,
  }
}
