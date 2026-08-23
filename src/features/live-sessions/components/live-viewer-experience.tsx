'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { WebRtcPlayer } from './webrtc-player'
import { LiveGradingResultViewer } from './live-grading-result-viewer'
import { BuyNowForm } from '@/features/orders/components/buy-now-form'
import { getPresentedListingDetails } from '@/features/presentations/actions/get-presented-listing'
import { getSelectedListingsForLiveSessionAction } from '../actions/get-selected-listings-action'
import { sessionEndedBroadcastPayloadSchema } from '../validation/session-ended-broadcast'
import type { LivePlaybackInfo } from '../queries/get-live-playback-info'
import type { SelectedListing } from '../queries/get-selected-listings-for-live-session'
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
  // Seeds local state below — updated reactively via postgres_changes
  // once realtime is wired up (see the effect further down), unlike the
  // prior once-per-page-load-only version. Option A (agreed design):
  // since a supplier can present the same listing more than once,
  // "upcoming" is computed at render time as "selected minus whichever
  // one is currently active," not as a stored/removed queue.
  initialSelectedListings: SelectedListing[]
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
  initialSelectedListings,
}: LiveViewerExperienceProps) {
  const [activePresentation, setActivePresentation] = useState<ActivePresentation | null>(
    initialActivePresentation
  )
  const [listingDetails, setListingDetails] = useState<PublicListing | null>(
    initialListingDetails
  )
  const [sessionEnded, setSessionEnded] = useState(false)
  const [selectedListings, setSelectedListings] = useState<SelectedListing[]>(
    initialSelectedListings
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
 
          // A presentation starting is exactly the moment a listing's
          // already_shown flag (Option B) could flip from false to
          // true — refreshed here too, not just on the selection-change
          // subscription below, so "Shown earlier" never goes stale
          // waiting on an unrelated selection edit.
          getSelectedListingsForLiveSessionAction(sessionId).then(setSelectedListings)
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
  // getSelectedListingsForLiveSessionAction's own comment for why.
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
          getSelectedListingsForLiveSessionAction(sessionId).then(setSelectedListings)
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
          getSelectedListingsForLiveSessionAction(sessionId).then(setSelectedListings)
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
 
  if (sessionEnded) {
    return (
      <div className="flex flex-col gap-2 rounded-md border border-input p-4">
        <p className="text-sm font-medium">This live session has ended.</p>
      </div>
    )
  }
 
  return (
    <div className="flex flex-col gap-4">
      {playbackInfo.status === 'ready' && (
        <WebRtcPlayer playbackUrl={playbackInfo.webRtcPlaybackUrl} />
      )}
 
      {playbackInfo.status === 'no_stream_id' && (
        <p className="text-sm text-muted-foreground">
          Playback is not currently available for this session.
        </p>
      )}
 
      {playbackInfo.status === 'cloudflare_error' && (
        <p className="text-sm text-muted-foreground">
          Playback could not be resolved right now. Please try again shortly.
        </p>
      )}
 
      {playbackInfo.status === 'ended' && (
        <p className="text-sm text-muted-foreground">This live session has ended.</p>
      )}
 
      {activePresentation && listingDetails ? (
        <div className="flex flex-col gap-2 rounded-md border border-input p-4">
          <div className="flex flex-col gap-1">
            <p className="font-medium">{listingDetails.title}</p>
            <p className="text-xs text-muted-foreground">
              {listingDetails.brand} · {listingDetails.category} · Grade{' '}
              {listingDetails.declared_grade}
            </p>
            <p className="text-sm">
              ${listingDetails.price.toFixed(2)} · {listingDetails.available_quantity} available
            </p>
          </div>
 
          {/* Reused completely unmodified — no second payment
              implementation. BuyNowForm/CheckoutFlow/initiatePurchase
              are entirely presentation-agnostic by design (orders are
              tied to listing_id, not presentation_id), so nothing here
              needs to know or pass along the current Presentation at
              all — it operates on whichever listing is currently
              presented, resolved the same way it always has been. */}
          <BuyNowForm
            listingId={listingDetails.id}
            availableQuantity={listingDetails.available_quantity}
            viewerRole={viewerRole}
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          No item is currently being presented.
        </p>
      )}
 
      <LiveGradingResultViewer
        liveSessionId={sessionId}
        activePresentationId={activePresentation?.id ?? null}
      />
 
      {/* Optional feature — only renders anything if the supplier has
          selected at least one listing. Option A (agreed design):
          "upcoming" is whatever's selected minus whatever's currently
          active, computed fresh on every render from
          activePresentation's own live-updating state above — not a
          separate stored/removed queue. This is exactly why a listing
          that's already been shown can still appear here again: if the
          supplier switches away from it, it goes right back into this
          list, matching how repeat-presentation actually works in this
          product. "Shown earlier" (Option B) is purely informational,
          from data already fetched — never affects what's listed. */}
      {selectedListings.filter((listing) => listing.id !== activePresentation?.listing_id)
        .length > 0 && (
        <div className="flex flex-col gap-2 rounded-md border border-input p-4">
          <h2 className="text-sm font-medium text-muted-foreground">Presented Listings</h2>
          <ul className="flex flex-col gap-1">
            {selectedListings
              .filter((listing) => listing.id !== activePresentation?.listing_id)
              .map((listing) => (
                <li key={listing.id} className="flex items-center gap-2 text-sm">
                  <span>{listing.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {listing.brand} · Grade {listing.declared_grade}
                  </span>
                  {listing.already_shown && (
                    <span className="text-xs text-muted-foreground">Shown earlier</span>
                  )}
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  )
}