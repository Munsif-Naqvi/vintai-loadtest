'use client'

import { cn } from '@/utils/utils'
import { useLiveViewerCount } from '../hooks/use-live-viewer-count'

interface LiveViewerCountBadgeProps {
  liveSessionId: string
  className?: string
}

// Compact viewer count for discovery thumbnails. Renders nothing while
// loading or on failure.
export function LiveViewerCountBadge({ liveSessionId, className }: LiveViewerCountBadgeProps) {
  const count = useLiveViewerCount(liveSessionId)

  if (count === null) {
    return null
  }

  return (
    <span
      className={cn(
        'rounded-md bg-black/55 px-2 py-0.5 font-mono text-[11px] font-medium text-white',
        className
      )}
    >
      {count} watching
    </span>
  )
}
