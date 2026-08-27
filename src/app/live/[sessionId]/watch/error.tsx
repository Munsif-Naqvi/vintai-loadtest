'use client'

import { LiveViewerErrorState } from '@/features/live-sessions/components/live-viewer-error-state'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <LiveViewerErrorState onRetry={reset} />
}
