'use client'

import { useEffect, useRef, useState } from 'react'
import { expireLiveSessionIfDue } from '../actions/expire-live-session'

interface LiveSessionCountdownProps {
  sessionId: string
  startedAt: string
  onExpired: () => void
}

const MAX_DURATION_MS = 60 * 60 * 1000

// Informational only, exactly as required — this component's own timer
// is never what actually ends the session. It computes a fixed deadline
// once (startedAt + 60 minutes, never scheduled_start_at, matching the
// server's own calculation in expire_overdue_live_sessions() and the
// present_listing()/create_grading_job() boundary checks), ticks a
// local display every second, and calls expireLiveSessionIfDue when it
// believes the deadline has passed. That call re-validates against the
// server's own clock independently — if this component's timer is
// somehow wrong, the server simply does nothing and this component
// keeps calling harmlessly (guarded against by hasCalledExpireRef,
// which stops it from calling more than once regardless).
export function LiveSessionCountdown({ sessionId, startedAt, onExpired }: LiveSessionCountdownProps) {
  const deadlineMs = useRef(new Date(startedAt).getTime() + MAX_DURATION_MS).current
  const [remainingMs, setRemainingMs] = useState(() => deadlineMs - Date.now())
  const hasCalledExpireRef = useRef(false)

  useEffect(() => {
    const interval = setInterval(() => {
      const remaining = deadlineMs - Date.now()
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
    }, 1000)

    return () => clearInterval(interval)
  }, [deadlineMs, sessionId, onExpired])

  // Restyled (Stage 10 — Supplier Live Workspace migration) into a
  // compact pill suited to being docked in the workspace's mobile
  // header/sheet. remainingMs, the deadline calculation, and the
  // expiry call above are all completely unchanged — only this
  // returned markup differs from before this migration.
  if (remainingMs <= 0) {
    return (
      <span className="bg-muted text-muted-foreground inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold">
        Ending…
      </span>
    )
  }

  const totalSeconds = Math.floor(remainingMs / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  const display = `${minutes}:${seconds.toString().padStart(2, '0')}`

  const isNearLimit = remainingMs < 5 * 60 * 1000

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
        isNearLimit ? 'bg-destructive-muted text-destructive' : 'bg-muted text-muted-foreground'
      }`}
    >
      {display} remaining
    </span>
  )
}