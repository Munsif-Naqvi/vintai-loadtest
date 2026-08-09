// Feature-level result type for live-sessions workflows, mirroring the
// listings feature's CreateListingResult convention.

export type CreateLiveSessionResult =
  | { success: true }
  | { success: false; error: string }

// Minimal shape for "My Live Sessions" — only the fields this slice
// displays. Deliberately excludes cloudflare_stream_id, started_at,
// ended_at, updated_at, and supplier_id (not needed for display; the
// query itself already scopes rows to the authenticated supplier).
export interface LiveSession {
  id: string
  title: string
  status: 'Scheduled' | 'Live' | 'Ended' | 'Expired'
  scheduled_start_at: string
  created_at: string
}