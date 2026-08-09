// Feature-level result type for live-sessions workflows, mirroring the
// listings feature's CreateListingResult convention.

export type CreateLiveSessionResult =
  | { success: true }
  | { success: false; error: string }



// Minimal shape for "My Live Sessions" — only the fields this slice
// displays. Deliberately excludes cloudflare_stream_id, ended_at,
// updated_at, and supplier_id (not needed for display; the query itself
// already scopes rows to the authenticated supplier). started_at is
// included so the management view can show it once a session is Live.
export interface LiveSession {
  id: string
  title: string
  status: 'Scheduled' | 'Live' | 'Ended' | 'Expired'
  scheduled_start_at: string
  started_at: string | null
  created_at: string
}