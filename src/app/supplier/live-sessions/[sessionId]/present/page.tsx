import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import {
  getOwnedLiveSession,
  getActivePresentation,
} from '@/features/presentations/queries/get-presenting-context'
import { getMyListings } from '@/features/listings/queries/get-my-listings'
import { PresentListingButton } from '@/features/presentations/components/present-listing-button'
import { ViewBroadcastDetailsButton } from '@/features/live-sessions/components/view-broadcast-details-button'
import { getLivePlaybackInfo } from '@/features/live-sessions/queries/get-live-playback-info'
import { WebRtcPlayer } from '@/features/live-sessions/components/webrtc-player'
import { LiveViewerCount } from '@/features/live-sessions/components/live-viewer-count'
import { LiveBroadcastAndGrading } from '@/features/live-sessions/components/live-broadcast-and-grading'
import { LiveGradingResultViewer } from '@/features/live-sessions/components/live-grading-result-viewer'
import { getUpcomingListingsForLiveSession } from '@/features/live-sessions/queries/get-upcoming-listings-for-live-session'
import { UpcomingListingsManager } from '@/features/live-sessions/components/upcoming-listings-manager'
import { LiveSessionCountdownWithRefresh } from '@/features/live-sessions/components/live-session-countdown-with-refresh'

interface PresentPageProps {
  params: Promise<{ sessionId: string }>
}
 
// Minimal UI to exercise the domain operation, per the milestone's scope
// — not final visual design. Reuses getMyListings() from the listings
// feature as-is rather than duplicating a listing query here.
export default async function PresentListingPage({ params }: PresentPageProps) {
  const { sessionId } = await params
 
  const profile = await getCurrentUserProfile()
 
  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          Unable to load your profile.
        </p>
      </main>
    )
  }
 
  const supabase = await createClient()
  const session = await getOwnedLiveSession(supabase, sessionId, profile.id)
 
  if (!session) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          This live session doesn't exist, or you don't have permission to manage it.
        </p>
        <Link
          href="/supplier/live-sessions"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Back to Live Sessions
        </Link>
      </main>
    )
  }
 
  // Pre-selection (Upcoming Listings) is deliberately available
  // regardless of session status — a session can be Scheduled up to 12
  // hours before going live, and a supplier may want to curate/adjust
  // their selection well before then, or even publish a new listing in
  // the meantime. Fetched here, before the Live/non-Live branch below,
  // for exactly that reason — everything else on this page (broadcast
  // controls, grading, actually presenting) genuinely does require Live
  // and stays gated on it.
  const [allListings, upcomingListings] = await Promise.all([
    getMyListings(supabase, profile.id),
    session.status === 'Ended'
      ? Promise.resolve([])
      : getUpcomingListingsForLiveSession(supabase, sessionId),
  ])
 
  // Widened (2026-08-27) to match live_session_selected_listings_insert_own's
  // own RLS condition, which now also allows OutOfStock — same
  // Published/OutOfStock eligibility already used by the existing ad-hoc
  // presenting picker further down and by present_listing() itself.
  const presentableListings = allListings.filter(
    (listing) => listing.status === 'Published' || listing.status === 'OutOfStock'
  )
  const upcomingIds = new Set(upcomingListings.map((listing) => listing.id))
  const availableToSelect = presentableListings.filter((listing) => !upcomingIds.has(listing.id))
 
  if (session.status !== 'Live') {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
        <div className="flex flex-col gap-2">
          <Link
            href="/supplier/live-sessions"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            ← Back to Live Sessions
          </Link>
          <h1 className="text-2xl font-semibold">{session.title}</h1>
          {session.status === 'Expired' ? (
            <>
              <p className="text-sm font-medium">Live session ended</p>
              <p className="text-sm text-muted-foreground">
                This session reached its 60-minute maximum duration. Broadcasting, grading, and
                presenting are no longer available for it.
              </p>
              <Link
                href="/supplier/live-sessions/new"
                className="text-sm underline-offset-4 hover:underline"
              >
                Start another live session
              </Link>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              This session is currently {session.status}. Broadcasting, grading, and presenting
              are only available once it's Live.
            </p>
          )}
        </div>
 
        {/* Available while Scheduled specifically so a supplier can
            curate their selection well ahead of going live, including
            after publishing something new in the meantime — see the
            comment above. Not shown at all once the session has Ended,
            since nothing more will ever be presented. */}
        {session.status === 'Scheduled' && (
          <UpcomingListingsManager
            liveSessionId={sessionId}
            availableToSelect={availableToSelect}
            initialUpcoming={upcomingListings}
          />
        )}
      </main>
    )
  }
 
  const [activePresentation, playbackInfo] = await Promise.all([
    getActivePresentation(supabase, sessionId),
    getLivePlaybackInfo(supabase, sessionId, profile.id),
  ])
 
  // Bug fix (2026-08-19): present_listing() previously only checked
  // ownership, not status, so a Draft/Archived listing could be
  // presented even though no viewer could ever see it (the viewer
  // correctly shows "No item is currently being presented" for a
  // non-public listing — that side was working as designed; this picker
  // offering Draft/Archived at all was the actual gap). getMyListings()
  // itself is intentionally left unfiltered — it also backs the general
  // listing-management page, where a supplier should see everything
  // regardless of status. presentableListings (computed above, now
  // shared with the pre-selection filter above too) is exactly what's
  // actually presentable here.
  const listings = presentableListings
 
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Link
          href="/supplier/live-sessions"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          ← Back to Live Sessions
        </Link>
        <h1 className="text-2xl font-semibold">{session.title}</h1>
        {session.started_at && (
          <LiveSessionCountdownWithRefresh sessionId={sessionId} startedAt={session.started_at} />
        )}
        <p className="text-sm text-muted-foreground">
          Select a listing to present. Selecting a new listing ends the currently
          presented one.
        </p>
        <ViewBroadcastDetailsButton sessionId={sessionId} />
      </div>
 
      <UpcomingListingsManager
        liveSessionId={sessionId}
        availableToSelect={availableToSelect}
        initialUpcoming={upcomingListings}
      />
 
      {/* Primary supplier broadcast path (Milestone C) — browser
          camera/mic direct to Cloudflare. The RTMPS/OBS credentials
          above remain available as a fallback for suppliers who prefer
          a dedicated broadcaster app; neither replaces the other.
          LiveGradingPanel (Milestone D) is layered on top of the same
          broadcaster instance here — grading never navigates away from
          this page or restarts the broadcast. */}
      <LiveBroadcastAndGrading
        sessionId={sessionId}
        activePresentationId={activePresentation?.id ?? null}
      />
 
      {playbackInfo.status === 'ready' && (
        <>
          {/* Deliberately NOT passing liveSessionId/countAsViewer here —
              this is the supplier's own self-preview of their own
              broadcast, not a real viewer. Passing those would
              incorrectly count the supplier watching their own stream.
              LiveViewerCount below is still shown, independently — it
              only reads the count, it never registers anyone. */}
          <WebRtcPlayer playbackUrl={playbackInfo.webRtcPlaybackUrl} />
          <LiveViewerCount liveSessionId={sessionId} />
        </>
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
 
      {/* Same component a real viewer sees on /live/[sessionId]/watch,
          shown here too as a live sanity check that the Realtime
          broadcast path is actually reaching a subscriber — separate
          from LiveGradingPanel's own result display above, which comes
          directly from the capture action's response, not the
          broadcast. */}
      <LiveGradingResultViewer
        liveSessionId={sessionId}
        activePresentationId={activePresentation?.id ?? null}
      />
 
      {listings.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {allListings.length === 0
            ? "You don't have any listings yet."
            : 'None of your listings are currently presentable. Publish or restock a listing to present it here.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {listings.map((listing) => (
            <li
              key={listing.id}
              className="flex items-center justify-between gap-4 rounded-md border border-input p-4"
            >
              <div className="flex flex-col gap-1">
                <span className="font-medium">{listing.title}</span>
                <span className="text-xs text-muted-foreground">
                  {listing.brand} · {listing.category}
                </span>
              </div>
 
              <PresentListingButton
                liveSessionId={sessionId}
                listingId={listing.id}
                isActive={activePresentation?.listing_id === listing.id}
              />
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
 
