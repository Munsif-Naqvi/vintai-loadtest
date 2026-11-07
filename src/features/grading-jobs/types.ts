import type {
  ObservedGrade,
  AssessmentStatus,
  DefectObservation,
  DefectSeverity,
} from './validation/grading-response'

// Rows graded before prompt v2 have no severity.
export type PersistedDefectObservation = Omit<DefectObservation, 'severity'> & {
  severity?: DefectSeverity
}

// Returns the server-confirmed image_number so the camera can track
// progress. `grading` is the persisted result, present only after the
// 3rd image has been graded.
// alreadyRecorded / out_of_sequence only arise when the caller sends
// expectedImageNumber (the mobile client); the web never does.
export type CaptureGradingMediaResult =
  | { success: true; imageNumber: number; complete: boolean; grading?: GradingJobResult; alreadyRecorded?: true }
  | { success: false; error: string; code?: 'out_of_sequence'; currentCount?: number }

export type CreateGradingJobResult =
  | { success: true; gradingJobId: string }
  | { success: false; error: string }

// alreadyFinished: the job completed/failed before the cancel landed
// (nothing to cancel), as opposed to a retryable failure.
export type CancelGradingJobResult =
  | { success: true }
  | { success: false; error: string; alreadyFinished?: true }

// public.grading_jobs. AI field types come from
// validation/grading-response.ts so they can't drift from the contract.
// AI and derived fields are null until the job is processed.

// Application-derived, not part of the AI contract.
export type VerificationResult = 'Match' | 'Mismatch' | 'Uncertain'

// Cancelled is supplier-initiated, from Pending or Processing.
export type GradingJobStatus = 'Pending' | 'Processing' | 'Completed' | 'Failed' | 'Cancelled'

export interface GradingJob {
  id: string
  presentation_id: string
  status: GradingJobStatus

  // AI-produced fields (see validation/grading-response.ts)
  observed_grade: ObservedGrade | null
  assessment_status: AssessmentStatus | null
  confidence: number | null
  assessment: string | null
  defects_found: PersistedDefectObservation[] | null
  uncertainty_reason: string | null

  // Application-derived fields
  verification_result: VerificationResult | null
  verification_reason: string | null

  raw_ai_response: unknown | null
  model: string | null
  prompt_version: string | null
  failure_reason: string | null
  created_at: string
  started_at: string | null
  completed_at: string | null
}

// Display view of a job's outcome; excludes audit fields
// (raw_ai_response, model, prompt_version).
export interface GradingJobResult {
  status: GradingJobStatus
  observed_grade: ObservedGrade | null
  assessment_status: AssessmentStatus | null
  confidence: number | null
  assessment: string | null
  defects_found: PersistedDefectObservation[] | null
  uncertainty_reason: string | null
  verification_result: VerificationResult | null
  verification_reason: string | null
  failure_reason: string | null
}