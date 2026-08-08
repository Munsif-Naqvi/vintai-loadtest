// Feature-level result type for live-sessions workflows, mirroring the
// listings feature's CreateListingResult convention.

export type CreateLiveSessionResult =
  | { success: true }
  | { success: false; error: string }