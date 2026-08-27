'use client'

import { useLiveViewerCount } from '../hooks/use-live-viewer-count'

interface LiveViewerCountProps {
  liveSessionId: string
}

// Rendered on both the reseller watch page and the supplier's present
// page; only one of those two pages' WebRtcPlayer instances is actually
// contributing to the count it displays, and this component has no need
// to know or care which. The fetch/poll logic itself lives in
// useLiveViewerCount, shared with LiveViewerCountBadge (the discovery
// grid's compact presentation of the same data) — unchanged behavior,
// just no longer duplicated.
//
// Auxiliary/non-critical by design: on any failure (network error, RPC
// error, count genuinely unavailable) this renders nothing at all,
// rather than an error message or a broken-looking "0 watching" — per
// the spec, viewer count must never imply something is wrong with the
// stream itself, and must never interfere with playback in any way.
export function LiveViewerCount({ liveSessionId }: LiveViewerCountProps) {
  const count = useLiveViewerCount(liveSessionId)

  if (count === null) {
    return null
  }

  return (
    <p className="text-xs text-muted-foreground">
      🔴 LIVE · {count} watching
    </p>
  )
}
