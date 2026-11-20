'use client'

import { useCallback, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  BrowserBroadcaster,
  type BroadcastHeartbeat,
  type BroadcastState,
  type BrowserBroadcasterHandle,
} from './browser-broadcaster'
import { getBroadcastDeadlines } from '../broadcast-lifecycle'
import { BroadcastStatusBadge } from './broadcast-status-badge'
import { LiveSessionStatusBadge } from './live-session-status-badge'
import { LiveGradingPanel } from './live-grading-panel'
import { LiveViewerCountBadge } from './live-viewer-count-badge'
import { useLiveRoom } from '../hooks/use-live-room'
import { EndLiveSessionButton } from './end-live-session-button'
import { ViewBroadcastDetailsButton } from './view-broadcast-details-button'
import { LiveSessionCountdownWithRefresh } from './live-session-countdown-with-refresh'
import { BroadcastStartupCountdown } from './broadcast-startup-countdown'
import type { StartupTimingState } from '../actions/extend-broadcast-startup'
import { UpcomingListingsManager } from './upcoming-listings-manager'
import { ActivePresentationCard } from '@/features/presentations/components/active-presentation-card'
import { SwitchPresentationPanel } from '@/features/presentations/components/switch-presentation-panel'
import type { Listing } from '@/features/listings/types'
import type { SelectedListing } from '../queries/get-selected-listings-for-live-session'

interface SelectableListing {
  id: string
  title: string
}

// Persisted broadcast timing, read by the present page at request time.
// serverNow lets the countdowns correct for a skewed device clock.
export interface WorkspaceBroadcastTiming {
  startedAt: string | null
  broadcastStartedAt: string | null
  broadcastLastSeenAt: string | null
  // One-time startup extension; null if unused.
  startupExtendedAt: string | null
  serverNow: string
}

interface SupplierLiveWorkspaceProps {
  sessionId: string
  timing: WorkspaceBroadcastTiming
  activePresentationId: string | null
  activeListing: Listing | null
  presentableListings: Listing[]
  hasAnyListings: boolean
  upcomingListings: SelectedListing[]
  availableToSelect: SelectableListing[]
  // The live-rooms WebSocket address, or null when rooms are off. The
  // workspace joins its own room as an observer (not counted) to show the
  // live viewer count.
  roomUrl: string | null
}

function CloseIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M2.5 2.5l8 8M10.5 2.5l-8 8" />
    </svg>
  )
}

// Supplier broadcast and control workspace. Holds the broadcasterRef
// shared by BrowserBroadcaster and LiveGradingPanel (a Server Component
// can't hold client refs). BrowserBroadcaster renders once and never
// unmounts; the grading/presenting panels are siblings so they can't
// disturb the WebRTC connection.
//
// One grid: a single column on mobile (video, then panels, grading
// first), video + sidebar from lg up.
export function SupplierLiveWorkspace({
  sessionId,
  timing,
  activePresentationId,
  activeListing,
  presentableListings,
  hasAnyListings,
  upcomingListings,
  availableToSelect,
  roomUrl,
}: SupplierLiveWorkspaceProps) {
  const room = useLiveRoom(roomUrl, sessionId, { observer: true })
  const broadcasterRef = useRef<BrowserBroadcasterHandle>(null)
  // Display only. The session is always Live on this page, but it isn't
  // broadcasting until Start Broadcasting is selected.
  const [broadcastState, setBroadcastState] = useState<BroadcastState>('idle')
  const isNotBroadcasting =
    broadcastState !== 'live' && broadcastState !== 'connecting' && broadcastState !== 'ending' && broadcastState !== 'ended'

  // Broadcast timing (2026-10-12): starts from what the page read from the
  // database and is kept current by each accepted heartbeat, so the
  // countdowns always reflect server state — including after a refresh
  // mid-broadcast, when the 60-minute and reconnection deadlines carry on
  // from the persisted timestamps rather than restarting.
  const router = useRouter()
  const [broadcastStartedAt, setBroadcastStartedAt] = useState(timing.broadcastStartedAt)
  const [broadcastLastSeenAt, setBroadcastLastSeenAt] = useState(timing.broadcastLastSeenAt)
  const [startupExtendedAt, setStartupExtendedAt] = useState(timing.startupExtendedAt)
  const [clockOffsetMs, setClockOffsetMs] = useState(() => new Date(timing.serverNow).getTime() - Date.now())

  // Authoritative timing returned by an extension request, granted or not.
  const handleStartupTiming = useCallback((state: StartupTimingState) => {
    setStartupExtendedAt(state.startupExtendedAt)
    if (state.broadcastStartedAt) {
      setBroadcastStartedAt(state.broadcastStartedAt)
    }
    setClockOffsetMs(new Date(state.serverNow).getTime() - Date.now())
  }, [])

  const handleHeartbeat = useCallback((heartbeat: BroadcastHeartbeat) => {
    setBroadcastStartedAt(heartbeat.broadcastStartedAt)
    setBroadcastLastSeenAt(heartbeat.broadcastLastSeenAt)
    setClockOffsetMs(new Date(heartbeat.serverNow).getTime() - Date.now())
  }, [])
  const handleSessionTerminated = useCallback(() => router.refresh(), [router])

  const deadlines = getBroadcastDeadlines({
    status: 'Live',
    started_at: timing.startedAt,
    broadcast_started_at: broadcastStartedAt,
    broadcast_last_seen_at: broadcastLastSeenAt,
    startup_extended_at: startupExtendedAt,
  })
  // Once a broadcast has started, any moment it isn't connected — a
  // dropped connection, or a reload that left the camera idle — runs the
  // reconnection window down.
  const isRecovering =
    deadlines.recoveryDeadline !== null && broadcastState !== 'live' && broadcastState !== 'ending' && broadcastState !== 'ended'

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
          {deadlines.broadcastDeadline !== null && (
            <LiveSessionCountdownWithRefresh
              sessionId={sessionId}
              deadlineMs={deadlines.broadcastDeadline}
              clockOffsetMs={clockOffsetMs}
              kind="duration"
            />
          )}
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold">
            Session <LiveSessionStatusBadge status="Live" />
          </span>
        </div>
        <EndLiveSessionButton
          sessionId={sessionId}
          variant="destructive"
          size="icon-sm"
          label={<CloseIcon />}
        />
      </div>

      {deadlines.startupDeadline !== null && (
        <BroadcastStartupCountdown
          sessionId={sessionId}
          deadlineMs={deadlines.startupDeadline}
          clockOffsetMs={clockOffsetMs}
          extensionUsed={startupExtendedAt !== null}
          onTimingUpdate={handleStartupTiming}
        />
      )}
      {isRecovering && (
        <LiveSessionCountdownWithRefresh
          sessionId={sessionId}
          deadlineMs={deadlines.recoveryDeadline as number}
          clockOffsetMs={clockOffsetMs}
          kind="recovery"
        />
      )}

      {/* grid-cols-1 is required: an implicit `auto` column grows to its
          max-content width, which pushed the page past the mobile
          viewport. */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="flex flex-col gap-2">
          <BrowserBroadcaster
            ref={broadcasterRef}
            sessionId={sessionId}
            onBroadcastStateChange={setBroadcastState}
            onHeartbeat={handleHeartbeat}
            onSessionTerminated={handleSessionTerminated}
            topOverlay={
              <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-center justify-between">
                {/* Broadcast status, not session status. */}
                <BroadcastStatusBadge state={broadcastState} />
                <div className="pointer-events-auto">
                  <LiveViewerCountBadge count={room.viewerCount} />
                </div>
              </div>
            }
          />
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="text-muted-foreground min-w-0 flex-1 text-xs">
              {isNotBroadcasting && !isRecovering
                ? 'Click on Start Broadcasting when you’re ready.'
                : broadcastState === 'live'
                  ? 'You’re broadcasting. Viewers can see your camera.'
                  : null}
            </p>
            <ViewBroadcastDetailsButton sessionId={sessionId} />
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          {activePresentationId && (
            <div className="rounded-xl border border-border bg-card p-3.5">
              <LiveGradingPanel
                sessionId={sessionId}
                presentationId={activePresentationId}
                broadcasterRef={broadcasterRef}
              />
            </div>
          )}

          <ActivePresentationCard listing={activeListing} />

          <SwitchPresentationPanel
            sessionId={sessionId}
            listings={presentableListings}
            activeListingId={activeListing?.id ?? null}
            emptyMessage={
              hasAnyListings
                ? undefined
                : "You don't have any listings yet."
            }
          />

          <UpcomingListingsManager
            liveSessionId={sessionId}
            availableToSelect={availableToSelect}
            initialUpcoming={upcomingListings}
          />
        </div>
      </div>
    </div>
  )
}
