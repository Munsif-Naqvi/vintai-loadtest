'use client'

import { LiveDiscoveryErrorState } from '@/features/live-sessions/components/live-discovery-error-state'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <LiveDiscoveryErrorState onRetry={reset} />
}
