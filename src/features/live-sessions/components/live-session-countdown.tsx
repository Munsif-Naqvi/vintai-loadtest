'use client'

import { useEffect, useRef, useState } from 'react'
import { expireLiveSessionIfDue } from '../actions/expire-live-session'

export type LiveSessionCountdownKind = 'duration' | 'recovery'

interface LiveSessionCountdownProps {
  sessionId: string
  // Epoch ms on the SERVER's clock (see broadcast-lifecycle.ts).
  deadlineMs: number
  // serverNow - Date.now(), so a skewed device clock doesn't shift the
  // countdown away from the server's own deadline.
  clockOffsetMs: number
  kind: LiveSessionCountdownKind
  onExpired: () => void
}

// Informational only — this component's timer is never what ends the
// session. Each deadline comes from persisted server timestamps
// (started_at / broadcast_started_at / broadcast_last_seen_at); when the
// countdown reaches zero it asks expireLiveSessionIfDue, which re-checks
// against the database clock and does nothing if the deadline hasn't
// really passed (the 30-second pg_cron sweep enforces the same deadlines
// regardless). hasCalledExpireRef keeps it to one call at a time.
//
// Lifecycle deadlines (2026-10-12):
//   duration  60 minutes from the confirmed broadcast start
//   recovery  reconnect within the 90-second window after an interruption
// The startup deadline (with its one-time extension) has its own component,
// BroadcastStartupCountdown, built on the same useDeadlineCountdown hook.
export function useDeadlineCountdown(
  sessionId: string,
  deadlineMs: number,
  clockOffsetMs: number,
  onExpired: () => void
): number {
  const [remainingMs, setRemainingMs] = useState(() => deadlineMs - (Date.now() + clockOffsetMs))
  const hasCalledExpireRef = useRef(false)

  useEffect(() => {
    function tick() {
      const remaining = deadlineMs - (Date.now() + clockOffsetMs)
      setRemainingMs(remaining)

      if (remaining <= 0 && !hasCalledExpireRef.current) {
        hasCalledExpireRef.current = true
        expireLiveSessionIfDue(sessionId).then((result) => {
          if (result.expired) {
            onExpired()
          } else {
            hasCalledExpireRef.current = false
          }
        })
      }
    }

    tick()
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [deadlineMs, clockOffsetMs, sessionId, onExpired])

  return remainingMs
}

export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  return `${Math.floor(totalSeconds / 60)}:${(totalSeconds % 60).toString().padStart(2, '0')}`
}

export function LiveSessionCountdown({
  sessionId,
  deadlineMs,
  clockOffsetMs,
  kind,
  onExpired,
}: LiveSessionCountdownProps) {
  const remainingMs = useDeadlineCountdown(sessionId, deadlineMs, clockOffsetMs, onExpired)
  const display = formatCountdown(remainingMs)

  if (kind === 'duration') {
    if (remainingMs <= 0) {
      return (
        <span className="bg-muted text-muted-foreground inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold">
          Ending…
        </span>
      )
    }

    const isNearLimit = remainingMs < 5 * 60 * 1000
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
          isNearLimit ? 'bg-destructive-muted text-destructive' : 'bg-muted text-muted-foreground'
        }`}
      >
        {display} broadcast time remaining
      </span>
    )
  }

  return (
    <div role="alert" className="bg-warning-muted text-warning rounded-lg px-3 py-2 text-xs font-semibold">
      {remainingMs <= 0
        ? 'Reconnection window over. Closing this session…'
        : `Broadcast interrupted. Reconnect within ${display} or this session will end. Your remaining broadcast time is unchanged.`}
    </div>
  )
}
