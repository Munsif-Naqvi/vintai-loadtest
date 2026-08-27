'use client'

import { cn } from '@/utils/utils'
import { useLiveViewerCount } from '../hooks/use-live-viewer-count'

interface LiveViewerCountBadgeProps {
  liveSessionId: string
  className?: string
}

// Compact-badge sibling of LiveViewerCount, for overlaying a session
// thumbnail in the discovery grid (the wireframe's .thumb-viewers).
// Shares useLiveViewerCount so the underlying fetch/poll mechanism is
// identical to the watch page's own viewer count — this component only
// changes how the same number is presented, never how it's obtained.
// Same fail-open behavior: renders nothing while loading or on failure.
export function LiveViewerCountBadge({ liveSessionId, className }: LiveViewerCountBadgeProps) {
  const count = useLiveViewerCount(liveSessionId)

  if (count === null) {
    return null
  }

  return (
    <span
      className={cn(
        'rounded-md bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white',
        className
      )}
    >
      {count} watching
    </span>
  )
}
