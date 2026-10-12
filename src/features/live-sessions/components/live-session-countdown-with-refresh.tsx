'use client'

import { useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { LiveSessionCountdown, type LiveSessionCountdownKind } from './live-session-countdown'

interface LiveSessionCountdownWithRefreshProps {
  sessionId: string
  deadlineMs: number
  clockOffsetMs: number
  kind: LiveSessionCountdownKind
}

// Thin wrapper solely to supply onExpired. router.refresh() re-fetches the
// present page's Server Component data, which then shows session.status
// !== 'Live' and falls into the page's existing "not Live" branch — where
// the reason (startup window, 60-minute limit, lost connection) is read
// back from the persisted timestamps.
export function LiveSessionCountdownWithRefresh({
  sessionId,
  deadlineMs,
  clockOffsetMs,
  kind,
}: LiveSessionCountdownWithRefreshProps) {
  const router = useRouter()
  const handleExpired = useCallback(() => router.refresh(), [router])

  return (
    <LiveSessionCountdown
      sessionId={sessionId}
      deadlineMs={deadlineMs}
      clockOffsetMs={clockOffsetMs}
      kind={kind}
      onExpired={handleExpired}
    />
  )
}
