// Unlike the plain success/error shapes reused elsewhere (AuthResult,
// CreateListingResult, CreateLiveSessionResult), this genuinely needs to
// return progress data — the client-side camera component tracks capture
// count across submissions and has no other way to learn the
// server-confirmed image_number.
export type CaptureGradingMediaResult =
  | { success: true; imageNumber: number; complete: boolean }
  | { success: false; error: string }

// createGradingJob() needs to hand the new job's id back to the UI so it
// can link into the grading capture page — the plain
// CreateLiveSessionResult shape has no room for that, so this is a
// separate, deliberately small extension rather than reshaping the
// shared type for every other action.
export type CreateGradingJobResult =
  | { success: true; gradingJobId: string }
  | { success: false; error: string }

// Domain type for public.grading_jobs, reflecting the finalized AI
// observation contract (Milestone 4.9.1). Every AI-produced/explanatory
// field is nullable: a freshly created job (status = 'Pending') has none
// of them populated yet, matching create_grading_job()'s actual insert
// (only presentation_id + status are set). No AI processing logic is
// implemented against this type in this slice — it is representation
// only.

// Matches public.listing_grade — the AI's observed grade is drawn from
// the same value space as a declared grade.
export type ObservedGrade = 'A' | 'B'

// Matches the new public.grading_assessment_status enum.
export type AssessmentStatus = 'assessable' | 'uncertain'

// Matches the existing public.verification_result enum.
export type VerificationResult = 'Match' | 'Mismatch' | 'Uncertain'

// Matches the existing public.grading_job_status enum. Unchanged by this
// milestone.
export type GradingJobStatus = 'Pending' | 'Processing' | 'Completed' | 'Failed'

// One structured defect observation within defects_found. Shape follows
// the finalized AI contract's example; kept as a plain object (no nested
// entity/table) per "do not introduce unnecessary normalization."
export interface DefectObservation {
  type: string
  location: string
  description: string
}

export interface GradingJob {
  id: string
  presentation_id: string
  status: GradingJobStatus

  // AI-produced fields
  observed_grade: ObservedGrade | null
  assessment_status: AssessmentStatus | null
  confidence: number | null
  assessment: string | null
  defects_found: DefectObservation[] | null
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