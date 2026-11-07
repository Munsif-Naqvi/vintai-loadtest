export type CreateLiveSessionResult =
  | { success: true }
  | { success: false; error: string }

export type CreateGradingJobResult =
  | { success: true; gradingJobId: string }
  | { success: false; error: string }

// Like CreateGradingJobResult, plus presentationId so the caller scopes
// its Realtime subscription to the presentation the job was created for.
export type StartLiveGradingJobResult =
  | { success: true; gradingJobId: string; presentationId: string }
  | { success: false; error: string }

// Shared by startLiveSession() and goLiveNow().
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

// Only the WHIP URL: the browser broadcaster never needs RTMP credentials.
// Shared core result for going live (immediate or scheduled): the web
// actions map it to LiveIngestResult; the mobile routes return only
// sessionId (never the RTMP credentials in ingest).
export type LiveSessionStartResult =
  | { success: true; sessionId: string; ingest: Extract<LiveIngestResult, { success: true }>['ingest'] }
  | { success: false; error: string }

export type BroadcastConnectionInfo =
  | { success: true; webRtcPublishUrl: string }
  | { success: false; error: string }

// The DB is authoritative: success means the session is Ended even if
// Cloudflare cleanup failed (reported via cloudflareCleanupWarning).
export type EndLiveSessionResult =
  | { success: true; cloudflareCleanupWarning?: string }
  | { success: false; error: string }

export interface LiveSession {
  id: string
  title: string
  status: 'Scheduled' | 'Live' | 'Ended' | 'Expired'
  scheduled_start_at: string
  started_at: string | null
  created_at: string
}