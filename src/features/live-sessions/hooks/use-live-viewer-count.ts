'use client'

import { useEffect, useState } from 'react'
import { getLiveSessionViewerCount } from '../actions/viewer-presence'
import { VIEWER_COUNT_POLL_INTERVAL_MS } from './viewer-presence-constants'

// Extracted from LiveViewerCount (Milestone E) so the exact same
// fetch/poll behavior can back more than one visual presentation (the
// watch page's inline text, and the discovery grid's compact badge)
// without duplicating the polling logic itself. No behavioral change:
// same action, same interval, same null-on-failure/loading semantics.
export function useLiveViewerCount(liveSessionId: string): number | null {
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

  return count
}
