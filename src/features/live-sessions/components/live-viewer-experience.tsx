'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Card } from '@/components/ui/card'
import { WebRtcPlayer } from './webrtc-player'
import { LiveViewerCountBadge } from './live-viewer-count-badge'
import { LiveGradingResultViewer } from './live-grading-result-viewer'
import { PresentedListingPanel } from '@/features/presentations/components/presented-listing-panel'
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
  // Resolved server-side by the watch page (getCurrentUserProfile), same
  // pattern as the listing detail page — passed through unchanged to
  // BuyNowForm below. Doesn't change while watching (a viewer isn't
  // expected to sign in/out mid-stream); no reason to make this
  // reactive.
  viewerRole: 'supplier' | 'reseller' | null
  // Seeds local state below, kept live via postgres_changes (see the
  // effects further down). Simplified design (2026-08-26): a listing
  // that's been presented at least once simply isn't included in this
  // list at all — no tag, no exclusion logic needed for "the currently
  // active one" specifically, since it's already excluded by the exact
  // same "has this been presented" rule the instant it becomes active.
  initialUpcomingListings: UpcomingListing[]
}

// The reactive core of the reseller-facing live viewer (Milestone E).
// Two independent Realtime subscriptions, each using the mechanism
// that's actually correct for what it's watching — see the migrations
// and broadcast-session-ended.ts for the full reasoning on why these
// differ:
//
//  1. Presentation changes — postgres_changes on public.presentations,
//     filtered to this session. This table already has a public RLS
//     policy (presentations_select_public), so postgres_changes
//     respects it natively; the only thing needed was adding the table
//     to the supabase_realtime publication (see migration).
//  2. Session ending — Broadcast on the existing private
//     'live-session:{id}' channel (the same one grading results use),
//     NOT postgres_changes on live_sessions — that table's public RLS
//     policy stops matching the exact instant a session ends, which
//     would likely suppress the very change event meant to signal it.
//
// WebRtcPlayer is reused completely unmodified — the video connection
// itself does not restart when the presentation changes (same broadcast,
// same playbackUrl throughout); only the presentation/listing/grading
// state around it updates.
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

  // Presentation changes — postgres_changes, not Broadcast. See the
  // component-level comment above for why this table specifically can
  // use the native RLS-respecting mechanism.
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

          // Defensive: postgres_changes payloads are the actual table
          // row, not something requiring the same forgery-resistant
          // runtime validation as a Broadcast payload (RLS already
          // guarantees this came from a real INSERT this caller is
          // permitted to see) — but a bare presence/shape check still
          // guards against an unexpected payload shape.
          if (!row.id || !row.listing_id) {
            return
          }

          setActivePresentation({ id: row.id, listing_id: row.listing_id })
          setListingDetails(null)

          getPresentedListingDetails(row.listing_id).then(setListingDetails)

          // A presentation starting is exactly the moment a listing
          // could drop out of the upcoming list for the first time —
          // refreshed here too, not just on the selection-change
          // subscription below, so this list never goes stale waiting
          // on an unrelated selection edit.
          getUpcomingListingsForLiveSessionAction(sessionId).then(setUpcomingListings)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [sessionId])

  // Selection changes — postgres_changes on
  // live_session_selected_listings, same mechanism and same reasoning
  // as the presentations subscription above (public RLS + publication
  // membership makes this safe and correct). A full refetch on either
  // event, not an incremental patch — see
  // getUpcomingListingsForLiveSessionAction's own comment for why.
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

  // Session ending — Broadcast, on the existing private channel.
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

  // Restyled (Stage 9 — Live Viewer UI migration) to match the
  // wireframe's stream-wrap layout (video column + sidebar). Every
  // condition/branch above and below is unchanged from before this
  // migration — sessionEnded, playbackInfo.status, activePresentation/
  // listingDetails, and upcomingListings.length all drive exactly the
  // same decisions they did before; only the markup each branch renders
  // is new. WebRtcPlayer itself is untouched (imported and invoked
  // exactly as before) — the LIVE viewer-count badge and the AI
  // grading overlay are absolutely positioned by *wrapping* it in a
  // relative container, not by editing anything inside it, so streaming
  // internals stay completely out of scope for this migration.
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

  return (
    <div className="grid gap-3.5 lg:grid-cols-[1fr_336px] lg:items-start">
      <div className="flex flex-col gap-2">
        {playbackInfo.status === 'ready' && (
          // Deliberately NOT a fixed-aspect, overflow-hidden box: WebRtcPlayer
          // itself renders both the video AND its own status/Mute/Reconnect
          // controls row beneath it (see that component), and clipping this
          // wrapper to the video's own aspect ratio would cut those controls
          // off — including Reconnect, which is how a viewer recovers from
          // connection_lost. This wrapper only needs `relative` so the
          // viewer-count badge and grading overlay (both absolutely
          // positioned, anchored to the top) land on the video itself, which
          // sits at the top of WebRtcPlayer's own layout — nothing here
          // changes WebRtcPlayer's internal markup, sizing, or behavior.
          <div className="relative w-full overflow-hidden rounded-xl">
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
          <div className="flex aspect-[3/2] w-full items-center justify-center rounded-xl bg-black p-6 text-center">
            <p className="text-sm text-white/60">
              Playback is not currently available for this session.
            </p>
          </div>
        )}

        {playbackInfo.status === 'cloudflare_error' && (
          <div className="flex aspect-[3/2] w-full items-center justify-center rounded-xl bg-black p-6 text-center">
            <p className="text-sm text-white/60">
              Playback could not be resolved right now. Please try again shortly.
            </p>
          </div>
        )}

        {playbackInfo.status === 'ended' && (
          <div className="flex aspect-[3/2] w-full items-center justify-center rounded-xl bg-black p-6 text-center">
            <p className="text-sm text-white/60">This live session has ended.</p>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2.5">
        {activePresentation && listingDetails ? (
          <PresentedListingPanel listing={listingDetails} viewerRole={viewerRole} sessionId={sessionId} />
        ) : (
          <Card className="items-center gap-1 py-8 text-center">
            <p className="text-sm font-semibold">Waiting for the next item</p>
            <p className="text-muted-foreground max-w-[220px] text-xs">
              The supplier is live but isn't presenting anything yet. This updates automatically.
            </p>
          </Card>
        )}

        {/* Optional feature — only renders anything if the supplier has
            selected at least one listing not yet presented. Simplified
            design (2026-08-26): upcomingListings already excludes
            anything ever presented in this session — including
            whatever's currently active, which gets its presentations
            row the instant it becomes active — so no filtering happens
            here at render time at all. "Upcoming" is an accurate name
            again specifically because this list only ever contains
            things genuinely not yet shown. */}
        <UpcomingListingsViewer listings={upcomingListings} />
      </div>
    </div>
  )
}