'use client'

import { useEffect, useState } from 'react'
import { getLiveSessionViewerCount } from '../actions/viewer-presence'
import { VIEWER_COUNT_POLL_INTERVAL_MS } from './viewer-presence-constants'

// Polls the viewer count; null while loading or on failure.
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
