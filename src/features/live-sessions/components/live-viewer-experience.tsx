'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Card } from '@/components/ui/card'
import { WebRtcPlayer } from './webrtc-player'
import { LiveViewerCountBadge } from './live-viewer-count-badge'
import { LiveGradingResultViewer } from './live-grading-result-viewer'
import { PresentedListingPanel } from '@/features/presentations/components/presented-listing-panel'
import { BuyNowForm } from '@/features/orders/components/buy-now-form'
import { UpcomingListingsViewer } from './upcoming-listings-viewer'
import { getPresentedListingDetails } from '@/features/presentations/actions/get-presented-listing'
import { getUpcomingListingsForLiveSessionAction } from '../actions/get-upcoming-listings-action'
import { sessionEndedBroadcastPayloadSchema } from '../validation/session-ended-broadcast'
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
  // Kept live via postgres_changes below. Already excludes any listing
  // presented in this session, including the active one.
  initialUpcomingListings: UpcomingListing[]
}

// Reseller live viewer. Two Realtime subscriptions:
//  1. Presentation/selection changes use postgres_changes: the tables have
//     public RLS policies and are in the supabase_realtime publication.
//  2. Session end uses Broadcast on the private 'live-session:{id}'
//     channel, because live_sessions' public RLS policy stops matching the
//     moment a session ends and would suppress that change event.
// WebRtcPlayer never restarts when the presentation changes.
export function LiveViewerExperience({
  sessionId,
  initialActivePresentation,
  initialListingDetails,
  playbackInfo,
  viewerRole,
  initialUpcomingListings,
}: LiveViewerExperienceProps) {
  const [activePresentation, setActivePresentation] = useState<ActivePresentation | null>(
    initialActivePresentation
  )
  const [listingDetails, setListingDetails] = useState<PublicListing | null>(
    initialListingDetails
  )
  const [sessionEnded, setSessionEnded] = useState(false)
  const [upcomingListings, setUpcomingListings] = useState<UpcomingListing[]>(
    initialUpcomingListings
  )

  useEffect(() => {
    const supabase = createClient()

    const channel = supabase
      .channel(`presentations-for-session:${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'presentations',
          filter: `live_session_id=eq.${sessionId}`,
        },
        (payload) => {
          const row = payload.new as { id?: string; listing_id?: string }

          // RLS guarantees the row is real; this only guards against an
          // unexpected payload shape.
          if (!row.id || !row.listing_id) {
            return
          }

          setActivePresentation({ id: row.id, listing_id: row.listing_id })
          setListingDetails(null)

          getPresentedListingDetails(row.listing_id).then(setListingDetails)

          // A new presentation can drop a listing from the upcoming list.
          getUpcomingListingsForLiveSessionAction(sessionId).then(setUpcomingListings)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [sessionId])

  // Full refetch on change rather than an incremental patch (see
  // getUpcomingListingsForLiveSessionAction).
  useEffect(() => {
    const supabase = createClient()

    const channel = supabase
      .channel(`selected-listings-for-session:${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'live_session_selected_listings',
          filter: `live_session_id=eq.${sessionId}`,
        },
        () => {
          getUpcomingListingsForLiveSessionAction(sessionId).then(setUpcomingListings)
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'live_session_selected_listings',
          filter: `live_session_id=eq.${sessionId}`,
        },
        () => {
          getUpcomingListingsForLiveSessionAction(sessionId).then(setUpcomingListings)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [sessionId])

  // Session ending: Broadcast on the private channel.
  useEffect(() => {
    const supabase = createClient()
    const channel = supabase.channel(`live-session:${sessionId}`, {
      config: { private: true },
    })

    channel
      .on('broadcast', { event: 'session_ended' }, (message) => {
        const parsed = sessionEndedBroadcastPayloadSchema.safeParse(message.payload)
        if (!parsed.success) {
          return
        }
        setSessionEnded(true)
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [sessionId])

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
              <WebRtcPlayer
                playbackUrl={playbackInfo.webRtcPlaybackUrl}
                liveSessionId={sessionId}
                countAsViewer
              />
              <div className="pointer-events-none absolute top-3 right-3 z-20">
                <LiveViewerCountBadge liveSessionId={sessionId} />
              </div>
              <LiveGradingResultViewer
                liveSessionId={sessionId}
                activePresentationId={activePresentation?.id ?? null}
              />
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