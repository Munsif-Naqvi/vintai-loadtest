'use client'

import { useRouter } from 'next/navigation'
import { LiveSessionCountdown } from './live-session-countdown'

interface LiveSessionCountdownWithRefreshProps {
  sessionId: string
  startedAt: string
}

// Thin wrapper solely to supply onExpired — the present page itself is
// a Server Component and can't call useRouter() directly. router.refresh()
// re-fetches the Server Component's data, which will now correctly show
// session.status !== 'Live' and fall into the page's existing "not Live"
// branch — reusing that existing state rather than building a separate
// "expired" view, per the spec's own instruction not to create a second
// parallel concept of duration-ended.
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