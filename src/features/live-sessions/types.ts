// Feature-level result type for live-sessions workflows, mirroring the
// listings feature's CreateListingResult convention.

export type CreateLiveSessionResult =
  | { success: true }
  | { success: false; error: string }

// createGradingJob() needs to hand the new job's id back to the UI so it
// can link into the grading capture page — the plain
// CreateLiveSessionResult shape has no room for that, so this is a
// separate, deliberately small extension rather than reshaping the
// shared type for every other action.
export type CreateGradingJobResult =
  | { success: true; gradingJobId: string }
  | { success: false; error: string }

// Sibling of CreateGradingJobResult, for startLiveGradingJob() (Milestone
// D) — the inline-workflow counterpart to createGradingJob(), which
// returns instead of redirecting. presentationId is included so the
// calling component can correctly scope its Realtime subscription and
// its own local state to the specific Presentation this grading job was
// created against, rather than "whichever presentation happens to be
// active" at any later point in time.
export type StartLiveGradingJobResult =
  | { success: true; gradingJobId: string; presentationId: string }
  | { success: false; error: string }

// Shared by startLiveSession() and goLiveNow() — both produce identical
// success/failure shapes (going Live either way, via the same
// Cloudflare-backed transition), so this is intentionally one type, not
// two near-duplicates. Ingest credentials are returned exactly once,
// here, on the response that actually created them — they are never
// persisted or retrievable again afterward.
export type LiveIngestResult =
  | {
      success: true
      ingest: {
        rtmpsUrl: string
        rtmpsStreamKey: string
        rtmpUrl: string
        rtmpStreamKey: string
        webRtcPublishUrl: string
      }
    }
  | { success: false; error: string }

// Deliberately narrower than LiveIngestResult: the browser broadcaster
// (Milestone C) needs only the WHIP publish URL to establish a WebRTC
// connection — it has no use for RTMPS/RTMP credentials, so those are
// not included here. "Provide only the minimum browser-safe information
// required" is enforced by this type's shape, not just by convention.
export type BroadcastConnectionInfo =
  | { success: true; webRtcPublishUrl: string }
  | { success: false; error: string }

// Ending a session is DB-authoritative (the session IS Ended once this
// returns success = true) even if Cloudflare-side cleanup didn't fully
// succeed — cloudflareCleanupWarning surfaces that without blocking or
// misrepresenting the outcome of the thing that actually matters most.
export type EndLiveSessionResult =
  | { success: true; cloudflareCleanupWarning?: string }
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