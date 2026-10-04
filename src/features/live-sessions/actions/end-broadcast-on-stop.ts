'use server'

import { endLiveSession } from './end-live-session'

// Sync Broadcast End with Live Session refinement: the explicit-stop
// counterpart to expireLiveSessionIfDue's automatic one-hour path (see
// expire-live-session.ts) — both ultimately call the SAME endLiveSession()
// action (the existing RPC/Cloudflare-cleanup/Realtime-broadcast
// cascade), rather than this reimplementing any of that itself. Called
// from BrowserBroadcaster's stopBroadcast() — the one place an explicit,
// definitive broadcast end is actually decided (as opposed to
// connection_lost there, a temporary disconnect that must never reach
// this function — see that file's own comment on why that branch never
// calls stopBroadcast at all).
//
// Deliberately swallows a failure here rather than surfacing it in the
// broadcaster's UI: the local WHIP connection has already been torn
// down by the time this runs regardless, and endLiveSession()'s own RPC
// is already a no-op (not an error) if the Live Session was already
// Ended/Expired by some other path (the separate "End Live Session"
// button, or the one-hour auto-expiry) — exactly the required "safe if
// already ended" behavior. If this call fails for a genuine reason
// (e.g. the request never reaches the server), the session is left
// Live with no active broadcast; the existing one-hour auto-expiry
// (expireLiveSessionIfDue / the cron sweep) is the same documented
// reliability backstop already relied on elsewhere for this class of
// gap — see max_live_session_duration.sql's own comment.
export async function endLiveSessionForExplicitBroadcastStop(sessionId: string): Promise<void> {
  try {
    await endLiveSession(sessionId, null, new FormData())
  } catch (error) {
    console.error(
      `Failed to end live session ${sessionId} after an explicit broadcast stop:`,
      error
    )
  }
}
