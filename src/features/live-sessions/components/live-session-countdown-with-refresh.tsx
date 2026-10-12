'use client'

import { useRouter } from 'next/navigation'
import { LiveSessionCountdown } from './live-session-countdown'

interface LiveSessionCountdownWithRefreshProps {
  sessionId: string
  startedAt: string
}

// Client wrapper so the Server Component page can refresh on expiry and
// fall into its existing "not Live" branch.
export function LiveSessionCountdownWithRefresh({
  sessionId,
  startedAt,
}: LiveSessionCountdownWithRefreshProps) {
  const router = useRouter()

  return (
    <LiveSessionCountdown
      sessionId={sessionId}
      startedAt={startedAt}
      onExpired={() => router.refresh()}
    />
  )
}