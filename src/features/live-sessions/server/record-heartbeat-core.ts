import type { SupabaseClient } from '@supabase/supabase-js'
import { liveSessionTag, PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// Heartbeat logic shared by the web route and the mobile route. All rules
// live in record_broadcast_heartbeat() (SECURITY DEFINER): owner, Verified,
// Live, within the startup deadline or the 60-minute / 95-second windows.

export type RecordHeartbeatResult =
  // Accepted: the server's authoritative broadcast timing.
  | { status: 'recorded'; broadcastStartedAt: string; broadcastLastSeenAt: string; serverNow: string }
  // Missing, not the caller's, not Live, or past a deadline: one outcome on
  // purpose, since the session is over and must not resume.
  | { status: 'inactive' }
  // Transient; the broadcaster retries and the recovery window covers it.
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

  // First heartbeat: the DB sets broadcast_started_at = now() in this
  // statement, so it equals server_now. The session turns live on the
  // cached pages, so refresh them; later heartbeats refresh nothing.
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
