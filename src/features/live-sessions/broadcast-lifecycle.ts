// Live-session broadcast timing (2026-10-12). Pure functions over the
// persisted live_sessions timestamps, shared by buyer-facing discovery and
// the supplier workspace so both read the same deadlines.
//
// These constants mirror the intervals enforced in the database by
// expire_overdue_live_sessions(), record_broadcast_heartbeat() and
// extend_broadcast_startup() (supabase/migrations/
// 20261012120000_broadcast_lifecycle_deadlines.sql and
// 20261012130000_broadcast_startup_extension.sql).
// The database is the authority — nothing here ends a session; it only
// decides what to display and when the supplier's browser should ask the
// server to re-check (expireLiveSessionIfDue).

export const BROADCAST_STARTUP_WINDOW_MS = 180 * 1000
// One-time extension of the startup window (5 minutes maximum in total).
export const BROADCAST_STARTUP_EXTENSION_MS = 120 * 1000
export const BROADCAST_MAX_DURATION_MS = 60 * 60 * 1000
// Every 15 s (was 5 s until 2026-11-18): each heartbeat is a database
// write, so 1,000 live suppliers made 200 writes a second at 5 s. The
// database's recovery check is last heartbeat + this + the recovery window
// (105 s: 20261118120000_supplier_heartbeat_15s.sql).
export const BROADCAST_HEARTBEAT_INTERVAL_MS = 15 * 1000
export const BROADCAST_RECOVERY_WINDOW_MS = 90 * 1000
// At this point the startup countdown offers the extension (if unused) or
// turns into a prominent reminder.
export const BROADCAST_STARTUP_REMINDER_MS = 30 * 1000
// No heartbeat for 25 s (one missed at 15 s, plus slack for a slow one):
// the broadcast is treated as interrupted for display purposes (buyers see
// "Reconnecting"). Fixed rather than 3 × the interval, which would now be
// 45 s.
export const BROADCAST_STALE_AFTER_MS = 25 * 1000

export interface BroadcastTiming {
  status: 'Scheduled' | 'Live' | 'Ended' | 'Expired'
  started_at: string | null
  broadcast_started_at: string | null
  broadcast_last_seen_at: string | null
  // When the one-time startup extension was granted; null if unused.
  startup_extended_at: string | null
}

export interface BroadcastDeadlines {
  // Set only while waiting for the first broadcast.
  startupDeadline: number | null
  // Set once broadcasting has started; never moves.
  broadcastDeadline: number | null
  // Set once broadcasting has started; moves forward with each heartbeat.
  // The 90-second window counts from the first missed heartbeat.
  recoveryDeadline: number | null
}

const toMs = (value: string | null) => (value ? new Date(value).getTime() : null)

export function getBroadcastDeadlines(timing: BroadcastTiming): BroadcastDeadlines {
  const startedAt = toMs(timing.started_at)
  const broadcastStartedAt = toMs(timing.broadcast_started_at)
  const lastSeenAt = toMs(timing.broadcast_last_seen_at)

  if (broadcastStartedAt === null) {
    return {
      startupDeadline:
        startedAt === null
          ? null
          : startedAt +
            BROADCAST_STARTUP_WINDOW_MS +
            (timing.startup_extended_at === null ? 0 : BROADCAST_STARTUP_EXTENSION_MS),
      broadcastDeadline: null,
      recoveryDeadline: null,
    }
  }

  return {
    startupDeadline: null,
    broadcastDeadline: broadcastStartedAt + BROADCAST_MAX_DURATION_MS,
    recoveryDeadline:
      (lastSeenAt ?? broadcastStartedAt) + BROADCAST_HEARTBEAT_INTERVAL_MS + BROADCAST_RECOVERY_WINDOW_MS,
  }
}

// What a buyer should see for a session. Derived from session status AND
// broadcast data — a Live session status alone never means video is up.
export type BuyerBroadcastAvailability = 'starting_soon' | 'live' | 'reconnecting' | 'unavailable'

export function deriveBuyerAvailability(
  timing: BroadcastTiming,
  nowMs: number = Date.now()
): BuyerBroadcastAvailability {
  if (timing.status !== 'Live' || timing.started_at === null) {
    return 'unavailable'
  }

  const { startupDeadline, broadcastDeadline, recoveryDeadline } = getBroadcastDeadlines(timing)

  if (startupDeadline !== null) {
    return nowMs < startupDeadline ? 'starting_soon' : 'unavailable'
  }

  if (nowMs >= (broadcastDeadline as number) || nowMs >= (recoveryDeadline as number)) {
    // Past a deadline the sweep hasn't applied yet — never shown as Live.
    return 'unavailable'
  }

  const lastSeenAt = toMs(timing.broadcast_last_seen_at) ?? 0
  return nowMs - lastSeenAt <= BROADCAST_STALE_AFTER_MS ? 'live' : 'reconnecting'
}

// The watch page's availability from cached session data (see
// getCachedWatchPageData): the heartbeat time is left out, because it
// changes every 15 s and a cached copy of it would wrongly look stale.
// So the page never says "reconnecting" (the player shows its own
// reconnect state) and doesn't catch a supplier who vanished in the ≤30 s
// before the pg_cron sweep expires the session. The startup window and the
// 60-minute cap, which are fixed times, still apply.
export function deriveWatchAvailability(timing: BroadcastTiming, nowMs: number = Date.now()): BuyerBroadcastAvailability {
  return deriveBuyerAvailability(
    timing.broadcast_started_at === null ? timing : { ...timing, broadcast_last_seen_at: new Date(nowMs).toISOString() },
    nowMs
  )
}

// Why an Expired session was closed, for the supplier's message. No
// reason column exists — 'Expired' already means "closed automatically"
// — so this reads it back from the timestamps.
export type SessionExpiryReason = 'not_started' | 'startup_timeout' | 'max_duration' | 'connection_lost'

export function deriveExpiryReason(
  session: BroadcastTiming & { ended_at: string | null }
): SessionExpiryReason {
  const startedAt = toMs(session.started_at)
  const broadcastStartedAt = toMs(session.broadcast_started_at)
  const endedAt = toMs(session.ended_at)

  if (startedAt === null) {
    // The Scheduled session's 12-hour start window lapsed.
    return 'not_started'
  }

  if (broadcastStartedAt === null) {
    // Sessions expired before broadcast tracking existed ran the old
    // 60-minute limit from activation.
    return endedAt !== null && endedAt - startedAt >= BROADCAST_MAX_DURATION_MS ? 'max_duration' : 'startup_timeout'
  }

  return endedAt !== null && endedAt >= broadcastStartedAt + BROADCAST_MAX_DURATION_MS
    ? 'max_duration'
    : 'connection_lost'
}
