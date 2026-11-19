'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { WebRtcPlayer } from './webrtc-player'
import { LiveViewerCountBadge } from './live-viewer-count-badge'
import { LiveGradingResultViewer } from './live-grading-result-viewer'
import { PresentedListingPanel } from '@/features/presentations/components/presented-listing-panel'
import { BuyNowForm } from '@/features/orders/components/buy-now-form'
import { UpcomingListingsViewer } from './upcoming-listings-viewer'
import { LiveRoomBusyNotice } from './live-room-busy-notice'
import { useLiveRoom } from '../hooks/use-live-room'
import { readRoomGrading, readRoomPresentation, readRoomUpcoming } from '../live-room-payloads'
import type { LivePlaybackInfo } from '../queries/get-live-playback-info'
import type { UpcomingListing } from '../queries/get-upcoming-listings-for-live-session'
import type { PublicListing } from '@/features/listings/types'

interface ActivePresentation {
  id: string
  listing_id: string
}

interface LiveViewerExperienceProps {
  sessionId: string
  initialActivePresentation: ActivePresentation | null
  initialListingDetails: PublicListing | null
  playbackInfo: LivePlaybackInfo
  // Resolved server-side; doesn't need to be reactive while watching.
  viewerRole: 'supplier' | 'reseller' | null
  // Already excludes any listing presented in this session, including the
  // active one.
  initialUpcomingListings: UpcomingListing[]
  // The live-rooms Worker's WebSocket address (wss://…), or null when live
  // rooms are not configured: the page then shows what it rendered with,
  // and the video still plays.
  roomUrl: string | null
}

// Reseller live viewer. Everything live (the item being presented, its
// details, the upcoming list, grading, the viewer count, the session
// ending) arrives on one WebSocket from the session's live room; nothing
// here calls the app or the database while watching (design rule 4).
// The page renders first with server data; the room's state takes over
// once it has had an event. WebRtcPlayer never restarts when the item
// changes.
export function LiveViewerExperience({
  sessionId,
  initialActivePresentation,
  initialListingDetails,
  playbackInfo,
  viewerRole,
  initialUpcomingListings,
  roomUrl,
}: LiveViewerExperienceProps) {
  const room = useLiveRoom(roomUrl, sessionId)
  const router = useRouter()
  const [refreshing, startRefresh] = useTransition()
  // Set when a viewer shut out of a full room asks for the latest item: the
  // server's fresh data then wins over whatever the room sent before (if
  // the viewer was connected once and got "full" on reconnecting).
  const [refreshedWhileFull, setRefreshedWhileFull] = useState(false)
  const roomFull = room.status === 'full'
  // Back in the room: its state is newest again (React's "adjust state
  // while rendering" pattern, no effect needed).
  if (!roomFull && refreshedWhileFull) setRefreshedWhileFull(false)
  const preferServerData = roomFull && refreshedWhileFull

  function showLatest() {
    setRefreshedWhileFull(true)
    // Re-renders this page's server part only (the current item, its
    // details, the upcoming list); the video and the room retry carry on.
    startRefresh(() => router.refresh())
  }

  // The room's item, once it has one; until then what the server rendered.
  const roomPresentation = preferServerData ? null : readRoomPresentation(room.state)
  const activePresentation: ActivePresentation | null = roomPresentation
    ? { id: roomPresentation.presentationId, listing_id: roomPresentation.listingId }
    : initialActivePresentation
  const listingDetails = roomPresentation ? roomPresentation.listing : initialListingDetails
  const upcomingListings = (room.version > 0 && !preferServerData ? readRoomUpcoming(room.state) : null) ?? initialUpcomingListings
  const grading = readRoomGrading(room.state)
  const sessionEnded = room.status === 'ended'

  if (sessionEnded) {
    return (
      <Card className="items-center gap-2 border-dashed py-10 text-center">
        <p className="text-base font-semibold">This live session has ended</p>
        <p className="text-muted-foreground max-w-sm text-sm">
          Anything you bought during it is already in your order history.
        </p>
      </Card>
    )
  }

  // Phones get the presented item's Buy Now pinned to the bottom of the
  // screen (sticky inside this component, so it never covers the footer).
  // Suppliers only get an explanation, which doesn't need pinning.
  const pinBuyOnPhone = activePresentation !== null && listingDetails !== null && viewerRole !== 'supplier'

  return (
    <div className="flex flex-col">
      <div className="grid gap-4 lg:grid-cols-[1fr_360px] lg:items-start lg:gap-6">
        <div className="-mx-4 flex flex-col gap-2 sm:mx-0">
          {playbackInfo.status === 'ready' && (
            // Not a fixed-aspect clipped box: WebRtcPlayer renders its own
            // controls (including Reconnect) below the video, and clipping
            // would hide them. `relative` only anchors the overlays.
            // Edge to edge on phones, rounded from sm up.
            <div className="relative w-full overflow-hidden sm:rounded-2xl">
              <WebRtcPlayer playbackUrl={playbackInfo.webRtcPlaybackUrl} />
              <div className="pointer-events-none absolute top-3 right-3 z-20">
                <LiveViewerCountBadge count={room.viewerCount} />
              </div>
              <LiveGradingResultViewer grading={grading} activePresentationId={activePresentation?.id ?? null} />
            </div>
          )}

          {playbackInfo.status === 'no_stream_id' && (
            <div className="flex aspect-[3/2] w-full items-center justify-center bg-black p-6 text-center sm:rounded-2xl">
              <p className="text-sm text-white/60">
                Playback is not currently available for this session.
              </p>
            </div>
          )}

          {playbackInfo.status === 'cloudflare_error' && (
            <div className="flex aspect-[3/2] w-full items-center justify-center bg-black p-6 text-center sm:rounded-2xl">
              <p className="text-sm text-white/60">
                Playback could not be resolved right now. Please try again shortly.
              </p>
            </div>
          )}

          {playbackInfo.status === 'ended' && (
            <div className="flex aspect-[3/2] w-full items-center justify-center bg-black p-6 text-center sm:rounded-2xl">
              <p className="text-sm text-white/60">This live session has ended.</p>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          {roomFull && <LiveRoomBusyNotice onShowLatest={showLatest} pending={refreshing} />}

          {activePresentation && listingDetails ? (
            <PresentedListingPanel
              listing={listingDetails}
              viewerRole={viewerRole}
              sessionId={sessionId}
              hideBuyOnPhone={pinBuyOnPhone}
            />
          ) : (
            <Card className="items-center gap-1 rounded-2xl py-8 text-center">
              <p className="text-sm font-semibold">Waiting for the next item</p>
              <p className="text-muted-foreground max-w-[220px] text-xs">
                The supplier is live but isn&apos;t presenting anything yet. This updates automatically.
              </p>
            </Card>
          )}

          {/* Renders only if there are selected listings not yet presented. */}
          <UpcomingListingsViewer listings={upcomingListings} />
        </div>
      </div>

      {pinBuyOnPhone && listingDetails && (
        <div className="bg-background/95 sticky bottom-0 z-30 -mx-4 mt-6 border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-12px_24px_-18px_rgba(19,32,26,0.35)] backdrop-blur sm:hidden">
          {/* Keyed so the quantity resets when the supplier switches items. */}
          <BuyNowForm
            key={listingDetails.id}
            listingId={listingDetails.id}
            availableQuantity={listingDetails.available_quantity}
            unitPrice={listingDetails.price}
            viewerRole={viewerRole}
            source="live"
            sessionId={sessionId}
          />
        </div>
      )}
    </div>
  )
}