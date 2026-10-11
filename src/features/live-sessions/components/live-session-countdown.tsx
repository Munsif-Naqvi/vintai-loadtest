'use client'

import { useEffect, useRef, useState } from 'react'
import { expireLiveSessionIfDue } from '../actions/expire-live-session'

interface LiveSessionCountdownProps {
  sessionId: string
  startedAt: string
  onExpired: () => void
}

const MAX_DURATION_MS = 60 * 60 * 1000

// Display only; the server decides expiry. Deadline is startedAt + 60
// minutes (matching the server's calculation). At the deadline it calls
// expireLiveSessionIfDue once (hasCalledExpireRef), which re-checks
// against server time.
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