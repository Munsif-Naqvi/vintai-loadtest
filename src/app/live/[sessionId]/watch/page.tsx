import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { getCachedWatchPageData } from '@/features/live-sessions/queries/cached'
import { LiveViewerExperience } from '@/features/live-sessions/components/live-viewer-experience'
import { liveRoomSocketUrl } from '@/lib/live-rooms/client'
import { LiveViewerUnavailableState } from '@/features/live-sessions/components/live-viewer-unavailable-state'
import { deriveWatchAvailability } from '@/features/live-sessions/broadcast-lifecycle'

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

  // Everything here except the viewer's own profile is the same for every
  // viewer of the session, so it comes from the shared cache: read once per
  // session, not once per viewer (getCachedWatchPageData). The profile is
  // read only for signed-in viewers, so BuyNowForm knows whether to show
  // the purchase form, a sign-in prompt or a reseller-only notice.
  const [data, viewerProfile] = await Promise.all([getCachedWatchPageData(sessionId), getCurrentUserProfile()])

  // Unchanged eligibility check (session exists AND status === 'Live').
  // See LiveViewerUnavailableState's own comment for why "not_found" can't
  // honestly say "ended" (live_sessions_select_public hides Ended/Expired
  // rows, so a nonexistent id and an ended session look the same here).
  if (!data) {
    return <LiveViewerUnavailableState reason="not_found" />
  }

  const { session, live } = data

  if (session.status !== 'Live' || !live) {
    return (
      <LiveViewerUnavailableState reason="scheduled" scheduledStartAt={session.scheduled_start_at} />
    )
  }

  const availability = deriveWatchAvailability(session)

  // Live in the database but past a broadcast deadline the expiry sweep
  // hasn't applied yet: never presented as watchable.
  if (availability === 'unavailable') {
    return <LiveViewerUnavailableState reason="not_found" />
  }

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
        initialActivePresentation={live.activePresentation}
        initialListingDetails={live.listing}
        playbackInfo={live.playback}
        viewerRole={viewerProfile?.role ?? null}
        initialUpcomingListings={live.upcoming}
        roomUrl={liveRoomSocketUrl()}
      />
    </div>
  )
}
