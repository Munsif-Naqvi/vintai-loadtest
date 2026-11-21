import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { getCachedWatchPageData } from '@/features/live-sessions/queries/cached'
import { LiveViewerExperience } from '@/features/live-sessions/components/live-viewer-experience'
import { liveRoomSocketUrl } from '@/lib/live-rooms/client'
import { LiveViewerUnavailableState } from '@/features/live-sessions/components/live-viewer-unavailable-state'
import { deriveWatchAvailability } from '@/features/live-sessions/broadcast-lifecycle'

// Based on broadcast data, not session status alone.
const AVAILABILITY_SUBTITLES = {
  live: 'Live now',
  starting_soon: 'Starting soon. The supplier is about to start broadcasting.',
  reconnecting: 'Reconnecting… The supplier’s broadcast was interrupted.',
} as const

interface WatchPageProps {
  params: Promise<{ sessionId: string }>
}

// Reseller live viewer. Resolves initial state only; LiveViewerExperience
// handles everything live. No auth: public RLS policies govern reads.
export default async function WatchLiveSessionPage({ params }: WatchPageProps) {
  const { sessionId } = await params

  // All but the viewer's profile is the same for every viewer, so it comes
  // from the per-session cache. The profile tells BuyNowForm what to show.
  const [data, viewerProfile] = await Promise.all([getCachedWatchPageData(sessionId), getCurrentUserProfile()])

  // Must exist and be Live; see LiveViewerUnavailableState for why
  // not_found can't say "ended".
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

  // Live in the DB but past a deadline the sweep hasn't applied: not watchable.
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
