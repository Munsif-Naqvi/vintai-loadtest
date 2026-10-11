import type {
  ObservedGrade,
  AssessmentStatus,
  DefectObservation,
  DefectSeverity,
} from './validation/grading-response'

// A defect as persisted in grading_jobs.defects_found. severity was added
// with prompt v2 (2026-10-08), so rows graded under prompt v1 don't have
// it — optional here, required in the AI response contract itself.
export type PersistedDefectObservation = Omit<DefectObservation, 'severity'> & {
  severity?: DefectSeverity
}

// Unlike the plain success/error shapes reused elsewhere (AuthResult,
// CreateListingResult, CreateLiveSessionResult), this genuinely needs to
// return progress data — the client-side camera component tracks capture
// count across submissions and has no other way to learn the
// server-confirmed image_number. `grading` is only present once the 3rd
// image triggers processGradingJob() and it has finished (Milestone
// 5.4) — it's the persisted result read back from grading_jobs, not a
// value computed here. Absent for captures 1 and 2.
export type CaptureGradingMediaResult =
  | { success: true; imageNumber: number; complete: boolean; grading?: GradingJobResult }
  | { success: false; error: string }

// createGradingJob() needs to hand the new job's id back to the UI so it
// can link into the grading capture page — the plain
// CreateLiveSessionResult shape has no room for that, so this is a
// separate, deliberately small extension rather than reshaping the
// shared type for every other action.
export type CreateGradingJobResult =
  | { success: true; gradingJobId: string }
  | { success: false; error: string }

// cancelGradingJob() reports whether the job is now persisted as
// Cancelled. alreadyFinished distinguishes "it completed/failed before
// the cancel landed" (nothing left to cancel) from a cancel that simply
// failed and can be retried.
export type CancelGradingJobResult =
  | { success: true }
  | { success: false; error: string; alreadyFinished?: true }

// Domain type for public.grading_jobs, reflecting the finalized AI
// observation contract (Milestone 4.9.1) and the finalized AI response
// contract (Milestone 5.2). observed_grade/assessment_status/
// defects_found are imported from validation/grading-response.ts (the
// contract's single source of truth) rather than redeclared here, so the
// persisted-row shape can't silently drift from what the AI is actually
// contracted to return. Every AI-produced/explanatory field is nullable:
// a freshly created job (status = 'Pending') has none of them populated
// yet, matching create_grading_job()'s actual insert (only
// presentation_id + status are set). No AI processing logic is
// implemented against this type in this slice — it is representation
// only.

// Matches the existing public.verification_result enum. Application-
// derived, not part of the AI response contract.
export type VerificationResult = 'Match' | 'Mismatch' | 'Uncertain'

// Matches the existing public.grading_job_status enum. Unchanged by this
// milestone.
// Cancelled (2026-10-11): supplier-initiated terminal state, reachable
// from Pending or Processing via cancel_grading_job().
export type GradingJobStatus = 'Pending' | 'Processing' | 'Completed' | 'Failed' | 'Cancelled'

export interface GradingJob {
  id: string
  presentation_id: string
  status: GradingJobStatus

  // AI-produced fields (see validation/grading-response.ts for the exact
  // contract and its cross-field invariants)
  observed_grade: ObservedGrade | null
  assessment_status: AssessmentStatus | null
  confidence: number | null
  assessment: string | null
  defects_found: PersistedDefectObservation[] | null
  uncertainty_reason: string | null

  // Application-derived fields
  verification_result: VerificationResult | null
  verification_reason: string | null

  // Existing, unchanged fields
  raw_ai_response: unknown | null
  model: string | null
  prompt_version: string | null
  failure_reason: string | null
  created_at: string
  started_at: string | null
  completed_at: string | null
}

// Minimal read-only view of a grading job's outcome, for display after
// processGradingJob() has run (Milestone 5.4). Deliberately excludes
// raw_ai_response, model, and prompt_version — audit fields, not
// end-user-facing result data. This is read back from the persisted row;
// nothing in the application re-derives these values.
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