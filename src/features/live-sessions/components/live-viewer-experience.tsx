'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { WebRtcPlayer } from './webrtc-player'
import { LiveGradingResultViewer } from './live-grading-result-viewer'
import { BuyNowForm } from '@/features/orders/components/buy-now-form'
import { getPresentedListingDetails } from '@/features/presentations/actions/get-presented-listing'
import { sessionEndedBroadcastPayloadSchema } from '../validation/session-ended-broadcast'
import type { LivePlaybackInfo } from '../queries/get-live-playback-info'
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
}: LiveViewerExperienceProps) {
  const [activePresentation, setActivePresentation] = useState<ActivePresentation | null>(
    initialActivePresentation
  )
  const [listingDetails, setListingDetails] = useState<PublicListing | null>(
    initialListingDetails
  )
  const [sessionEnded, setSessionEnded] = useState(false)
 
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
 
          {/* Reused completely unmodified from F1 — no second payment
              implementation. BuyNowForm/startCheckout/initiatePurchase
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
    </div>
  )
}