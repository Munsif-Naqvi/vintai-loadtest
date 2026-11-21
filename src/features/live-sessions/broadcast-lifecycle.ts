// Broadcast timing, as pure functions over live_sessions timestamps, shared
// by buyer discovery and the supplier workspace. Constants mirror the
// database (expire_overdue_live_sessions(), record_broadcast_heartbeat(),
// extend_broadcast_startup()), which is the authority: nothing here ends a
// session, it only decides what to show and when to ask the server.

export const BROADCAST_STARTUP_WINDOW_MS = 180 * 1000
// One-time startup extension (5 minutes total).
export const BROADCAST_STARTUP_EXTENSION_MS = 120 * 1000
export const BROADCAST_MAX_DURATION_MS = 60 * 60 * 1000
// Each heartbeat is a DB write (1,000 suppliers at 5 s = 200 writes/s). The
// DB's recovery check is last heartbeat + this + 105 s; change both together.
export const BROADCAST_HEARTBEAT_INTERVAL_MS = 15 * 1000
export const BROADCAST_RECOVERY_WINDOW_MS = 90 * 1000
// When the countdown offers the extension (or becomes a reminder).
export const BROADCAST_STARTUP_REMINDER_MS = 30 * 1000
// One missed 15 s heartbeat plus slack: shown as "Reconnecting". Fixed, not
// 3 × the interval (that would be 45 s).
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
  // Moves forward with each heartbeat; 90 s from the first missed one.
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

// A Live status alone never means video is up.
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
    // Past a deadline the sweep hasn't applied yet: never shown as Live.
    return 'unavailable'
  }

  const lastSeenAt = toMs(timing.broadcast_last_seen_at) ?? 0
  return nowMs - lastSeenAt <= BROADCAST_STALE_AFTER_MS ? 'live' : 'reconnecting'
}

// For the cached watch page: ignores the heartbeat (it changes every 15 s,
// so a cached copy would look stale). So it never says "reconnecting" (the
// player shows its own) and misses a supplier who vanished in the ≤30 s
// before the sweep; the startup window and 60-minute cap still apply.
export function deriveWatchAvailability(timing: BroadcastTiming, nowMs: number = Date.now()): BuyerBroadcastAvailability {
  return deriveBuyerAvailability(
    timing.broadcast_started_at === null ? timing : { ...timing, broadcast_last_seen_at: new Date(nowMs).toISOString() },
    nowMs
  )
}

// Why a session Expired, read back from timestamps (there's no reason column).
export type SessionExpiryReason = 'not_started' | 'startup_timeout' | 'max_duration' | 'connection_lost'

export function deriveExpiryReason(
  session: BroadcastTiming & { ended_at: string | null }
): SessionExpiryReason {
  const startedAt = toMs(session.started_at)
  const broadcastStartedAt = toMs(session.broadcast_started_at)
  const endedAt = toMs(session.ended_at)

  if (startedAt === null) {
    // The 12-hour start window lapsed.
    return 'not_started'
  }

  if (broadcastStartedAt === null) {
    // Pre-tracking sessions: the old 60-minute limit from activation.
    return endedAt !== null && endedAt - startedAt >= BROADCAST_MAX_DURATION_MS ? 'max_duration' : 'startup_timeout'
  }

  return endedAt !== null && endedAt >= broadcastStartedAt + BROADCAST_MAX_DURATION_MS
    ? 'max_duration'
    : 'connection_lost'
}
