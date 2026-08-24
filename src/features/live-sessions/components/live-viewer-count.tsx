'use client'

import { useEffect, useState } from 'react'
import { getLiveSessionViewerCount } from '../actions/viewer-presence'
import { VIEWER_COUNT_POLL_INTERVAL_MS } from '../viewer-presence-constants'

interface LiveViewerCountProps {
  liveSessionId: string
}

// Deliberately decoupled from viewer registration entirely (see
// WebRtcPlayer's countAsViewer prop) — this component only ever reads
// the count, never registers anyone. Rendered on both the reseller
// watch page and the supplier's present page; only one of those two
// pages' WebRtcPlayer instances is actually contributing to the count
// it displays, and this component has no need to know or care which.
//
// Auxiliary/non-critical by design: on any failure (network error, RPC
// error, count genuinely unavailable) this renders nothing at all,
// rather than an error message or a broken-looking "0 watching" — per
// the spec, viewer count must never imply something is wrong with the
// stream itself, and must never interfere with playback in any way.
export function LiveViewerCount({ liveSessionId }: LiveViewerCountProps) {
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false

    async function poll() {
      const result = await getLiveSessionViewerCount(liveSessionId)
      if (!cancelled) {
        setCount(result)
      }
    }

    poll()
    const interval = setInterval(poll, VIEWER_COUNT_POLL_INTERVAL_MS)

    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [liveSessionId])

  if (count === null) {
    return null
  }

  return (
    <p className="text-xs text-muted-foreground">
      🔴 LIVE · {count} watching
    </p>
  )
}