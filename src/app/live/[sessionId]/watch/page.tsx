import { createClient } from '@/lib/supabase/server'
import {
  getPublicLiveSession,
  getActivePresentation,
} from '@/features/presentations/queries/get-presenting-context'
import { getPublicLivePlaybackInfo } from '@/features/live-sessions/queries/get-public-live-playback-info'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { getUpcomingListingsForLiveSession } from '@/features/live-sessions/queries/get-upcoming-listings-for-live-session'
import { LiveViewerExperience } from '@/features/live-sessions/components/live-viewer-experience'
import { liveRoomSocketUrl } from '@/lib/live-rooms/client'
import { LiveViewerUnavailableState } from '@/features/live-sessions/components/live-viewer-unavailable-state'
import { deriveBuyerAvailability } from '@/features/live-sessions/broadcast-lifecycle'

// 2026-10-12: what the viewer is told, from broadcast data rather than
// session status alone.
const AVAILABILITY_SUBTITLES = {
  live: 'Live now',
  starting_soon: 'Starting soon. The supplier is about to start broadcasting.',
  reconnecting: 'Reconnecting… The supplier’s broadcast was interrupted.',
} as const

interface WatchPageProps {
  params: Promise<{ sessionId: string }>
}

// Reseller-facing live viewer (Stage 9 UI migration of Milestone E).
// Still the same minimal entry-point/composition role as before this
// migration — everything reactive (presentation switches, session
// ending, grading results) lives in LiveViewerExperience, a client
// component; this route only resolves initial server-rendered state.
// No auth required: relies entirely on existing public RLS policies
// (live_sessions_select_public, presentations_select_public) for what
// it's allowed to read — the same visibility/security model already
// governing everything else here, not a new one introduced for this
// page.
export default async function WatchLiveSessionPage({ params }: WatchPageProps) {
  const { sessionId } = await params
  const supabase = await createClient()

  const session = await getPublicLiveSession(supabase, sessionId)

  // Unchanged eligibility check (session exists AND status === 'Live')
  // — only the two "not watchable" outcomes now render distinct,
  // honest messaging instead of one generic message. See
  // LiveViewerUnavailableState's own comment for why "not_found" can't
  // honestly say "ended" (live_sessions_select_public hides Ended/
  // Expired rows entirely, so a nonexistent id and an already-ended
  // session are indistinguishable from here).
  if (!session) {
    return <LiveViewerUnavailableState reason="not_found" />
  }

  if (session.status !== 'Live') {
    return (
      <LiveViewerUnavailableState reason="scheduled" scheduledStartAt={session.scheduled_start_at} />
    )
  }

  const availability = deriveBuyerAvailability(session)

  // Live in the database but past a broadcast deadline the expiry sweep
  // hasn't applied yet: never presented as watchable.
  if (availability === 'unavailable') {
    return <LiveViewerUnavailableState reason="not_found" />
  }

  const [activePresentation, playbackInfo, viewerProfile, upcomingListings] = await Promise.all([
    getActivePresentation(supabase, sessionId),
    getPublicLivePlaybackInfo(supabase, sessionId),
    // Not an access gate for this page — the live session itself stays
    // fully public regardless. This exists only so BuyNowForm (rendered
    // inside LiveViewerExperience below) knows whether to show the
    // purchase form, a sign-in prompt, or a reseller-only notice —
    // same reasoning and same pattern just added to the listing detail
    // page.
    getCurrentUserProfile(),
    // Initial server-side fetch only — LiveViewerExperience takes over
    // reactively from here via postgres_changes (both a selection
    // change and a presentation change can affect what this list shows,
    // per that component's own subscriptions).
    getUpcomingListingsForLiveSession(supabase, sessionId),
  ])

  // Fetched server-side purely to avoid an extra client round-trip on
  // first paint — LiveViewerExperience takes over from here for any
  // subsequent presentation change.
  const initialListingDetails = activePresentation
    ? await getPublishedListingById(supabase, activePresentation.listing_id)
    : null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2.5">
          {availability === 'live' && (
            <span className="bg-live text-live-foreground inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-bold tracking-wide">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-white motion-safe:animate-pulse" />
              LIVE
            </span>
          )}
          <h1 className="min-w-0 truncate text-2xl font-extrabold content:text-3xl">{session.title}</h1>
        </div>
        {availability !== 'live' && (
          <p className="text-muted-foreground text-sm">{AVAILABILITY_SUBTITLES[availability]}</p>
        )}
      </div>

      <LiveViewerExperience
        sessionId={sessionId}
        initialActivePresentation={activePresentation}
        initialListingDetails={initialListingDetails}
        playbackInfo={playbackInfo}
        viewerRole={viewerProfile?.role ?? null}
        initialUpcomingListings={upcomingListings}
        roomUrl={liveRoomSocketUrl()}
      />
    </div>
  )
}
