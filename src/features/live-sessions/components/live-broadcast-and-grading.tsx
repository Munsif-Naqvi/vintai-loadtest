'use client'

import { useRef } from 'react'
import { BrowserBroadcaster, type BrowserBroadcasterHandle } from './browser-broadcaster'
import { LiveGradingPanel } from './live-grading-panel'

interface LiveBroadcastAndGradingProps {
  sessionId: string
  activePresentationId: string | null
}

// Exists solely to hold the ref shared between BrowserBroadcaster and
// LiveGradingPanel (Milestone D) — the Present page itself is a Server
// Component and cannot hold client-side refs. BrowserBroadcaster is
// rendered exactly once here and never unmounts for any grading-related
// reason: LiveGradingPanel is a sibling, not a replacement, so opening,
// running, or closing the grading workflow never affects the
// broadcaster's mount lifecycle or its active WebRTC connection.
export function LiveBroadcastAndGrading({
  sessionId,
  activePresentationId,
}: LiveBroadcastAndGradingProps) {
  const broadcasterRef = useRef<BrowserBroadcasterHandle>(null)

  return (
    <>
      <BrowserBroadcaster ref={broadcasterRef} sessionId={sessionId} />

      {activePresentationId && (
        <LiveGradingPanel
          sessionId={sessionId}
          presentationId={activePresentationId}
          broadcasterRef={broadcasterRef}
        />
      )}
    </>
  )
}