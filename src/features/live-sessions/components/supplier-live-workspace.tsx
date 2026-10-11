'use client'

import { useRef, useState } from 'react'
import { BrowserBroadcaster, type BroadcastState, type BrowserBroadcasterHandle } from './browser-broadcaster'
import { BroadcastStatusBadge } from './broadcast-status-badge'
import { LiveSessionStatusBadge } from './live-session-status-badge'
import { LiveGradingPanel } from './live-grading-panel'
import { LiveViewerCountBadge } from './live-viewer-count-badge'
import { EndLiveSessionButton } from './end-live-session-button'
import { ViewBroadcastDetailsButton } from './view-broadcast-details-button'
import { LiveSessionCountdownWithRefresh } from './live-session-countdown-with-refresh'
import { UpcomingListingsManager } from './upcoming-listings-manager'
import { ActivePresentationCard } from '@/features/presentations/components/active-presentation-card'
import { SwitchPresentationPanel } from '@/features/presentations/components/switch-presentation-panel'
import type { Listing } from '@/features/listings/types'
import type { SelectedListing } from '../queries/get-selected-listings-for-live-session'

interface SelectableListing {
  id: string
  title: string
}

interface SupplierLiveWorkspaceProps {
  sessionId: string
  startedAt: string | null
  activePresentationId: string | null
  activeListing: Listing | null
  presentableListings: Listing[]
  hasAnyListings: boolean
  upcomingListings: SelectedListing[]
  availableToSelect: SelectableListing[]
}

function CloseIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M2.5 2.5l8 8M10.5 2.5l-8 8" />
    </svg>
  )
}

// Purpose-built supplier broadcast + control interface (Stage 10),
// replacing the previous LiveBroadcastAndGrading — same reason for
// existing (it holds the broadcasterRef shared between BrowserBroadcaster
// and LiveGradingPanel, a Server Component can't hold client refs), now
// also the workspace's layout root. BrowserBroadcaster is rendered
// exactly once here and never unmounts for any grading/presenting-
// related reason: LiveGradingPanel, ActivePresentationCard, and
// SwitchPresentationPanel are all siblings, not replacements, so none of
// them affect the broadcaster's mount lifecycle or its active WebRTC
// connection.
//
// Mobile-first: a single grid (no separate mobile/desktop trees) that is
// one column by default — video, then countdown/end-session context,
// then the grading/presenting/switch/upcoming panels — widening to a
// video+sidebar split only at the lg breakpoint for desktop. AI grading
// sits first in that panel column (2026-10-11), above the currently
// presented listing, so on mobile the capture controls are directly
// under the video; on desktop the same order applies within the sidebar.
export function SupplierLiveWorkspace({
  sessionId,
  startedAt,
  activePresentationId,
  activeListing,
  presentableListings,
  hasAnyListings,
  upcomingListings,
  availableToSelect,
}: SupplierLiveWorkspaceProps) {
  const broadcasterRef = useRef<BrowserBroadcasterHandle>(null)
  // Mirrors BrowserBroadcaster's own BroadcastState (via
  // onBroadcastStateChange) — display only. This page is only rendered
  // for a Live session, so session status here is always Live; broadcast
  // status is tracked separately because a Live session isn't
  // broadcasting until the supplier selects Start Broadcasting.
  const [broadcastState, setBroadcastState] = useState<BroadcastState>('idle')
  const isNotBroadcasting =
    broadcastState !== 'live' && broadcastState !== 'connecting' && broadcastState !== 'ending' && broadcastState !== 'ended'

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
          {startedAt && <LiveSessionCountdownWithRefresh sessionId={sessionId} startedAt={startedAt} />}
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

      {/* grid-cols-1 at the base breakpoint is load-bearing, not
          decorative: with no explicit column count, CSS Grid sizes an
          implicit column to `auto` — which grows to the MAX-CONTENT
          width of whatever it contains, not the grid's own available
          width. Any un-shrinkable content anywhere inside this column
          (long text, a fixed-size control, etc.) was silently widening
          the entire grid — and therefore the video, the cards, every
          child — past the mobile viewport, which is what forced the
          whole page to render zoomed out until manually pinch-zoomed.
          `grid-cols-1` makes the column an actual 1fr track (sized to
          the grid's real available space) instead of a content-driven
          one; lg:grid-cols-[1fr_340px] still overrides it for desktop. */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="flex flex-col gap-2">
          <BrowserBroadcaster
            ref={broadcasterRef}
            sessionId={sessionId}
            onBroadcastStateChange={setBroadcastState}
            topOverlay={
              <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-center justify-between">
                {/* Broadcast status, not session status: the old
                    always-on "LIVE" badge here read as "you're on air"
                    even before Start Broadcasting was selected. */}
                <BroadcastStatusBadge state={broadcastState} />
                <div className="pointer-events-auto">
                  <LiveViewerCountBadge liveSessionId={sessionId} />
                </div>
              </div>
            }
          />
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="text-muted-foreground min-w-0 flex-1 text-xs">
              {isNotBroadcasting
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
