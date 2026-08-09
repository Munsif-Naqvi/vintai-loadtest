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