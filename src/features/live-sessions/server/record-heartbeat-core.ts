import type { SupabaseClient } from '@supabase/supabase-js'
import { liveSessionTag, PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// Shared broadcast-heartbeat logic for the web route
// (app/api/live-sessions/[sessionId]/broadcast-heartbeat) and the planned
// mobile route. The caller authenticates first and passes a Supabase
// client acting as that user (cookie or Bearer).
//
// All authorization and lifecycle rules live in record_broadcast_heartbeat()
// (SECURITY DEFINER): supplier_id = auth.uid(), Verified supplier, status
// Live, inside the startup deadline or the 60-minute / 95-second windows.
// The first accepted heartbeat sets broadcast_started_at.

export type RecordHeartbeatResult =
  // Accepted: the server's authoritative broadcast timing.
  | { status: 'recorded'; broadcastStartedAt: string; broadcastLastSeenAt: string; serverNow: string }
  // No row: missing, not the caller's, not Live, or past a deadline. One
  // outcome on purpose — the session is over and must not be resumed.
  | { status: 'inactive' }
  // The RPC failed: transient; the broadcaster keeps trying and the
  // recovery window covers a short outage.
  | { status: 'unavailable' }

interface HeartbeatRow {
  broadcast_started_at: string
  broadcast_last_seen_at: string
  server_now: string
}

export async function recordBroadcastHeartbeat(
  ctx: { supabase: SupabaseClient },
  sessionId: string
): Promise<RecordHeartbeatResult> {
  const { data, error } = await ctx.supabase.rpc('record_broadcast_heartbeat', {
    p_live_session_id: sessionId,
  })

  if (error) {
    return { status: 'unavailable' }
  }

  const row = (Array.isArray(data) ? data[0] : undefined) as HeartbeatRow | undefined

  if (!row) {
    return { status: 'inactive' }
  }

  // The first accepted heartbeat starts the broadcast: the database sets
  // broadcast_started_at to now() in this same statement, so it equals
  // server_now exactly. That turns the session from "starting soon" to
  // live on the cached browsing pages, so refresh them; later heartbeats
  // change nothing public and refresh nothing.
  if (row.broadcast_started_at === row.server_now) {
    refreshPublicData(PUBLIC_TAGS.live, liveSessionTag(sessionId))
  }

  return {
    status: 'recorded',
    broadcastStartedAt: row.broadcast_started_at,
    broadcastLastSeenAt: row.broadcast_last_seen_at,
    serverNow: row.server_now,
  }
}
