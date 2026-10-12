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
import { LiveViewerUnavailableState } from '@/features/live-sessions/components/live-viewer-unavailable-state'

interface WatchPageProps {
  params: Promise<{ sessionId: string }>
}

// Reseller live viewer. Resolves initial state only; LiveViewerExperience
// handles everything reactive. No auth: public RLS policies govern reads.
export default async function WatchLiveSessionPage({ params }: WatchPageProps) {
  const { sessionId } = await params
  const supabase = await createClient()

  const session = await getPublicLiveSession(supabase, sessionId)

  // Session must exist and be Live; see LiveViewerUnavailableState for
  // why not_found can't say "ended".
  if (!session) {
    return <LiveViewerUnavailableState reason="not_found" />
  }

  if (session.status !== 'Live') {
    return (
      <LiveViewerUnavailableState reason="scheduled" scheduledStartAt={session.scheduled_start_at} />
    )
  }

  const [activePresentation, playbackInfo, viewerProfile, upcomingListings] = await Promise.all([
    getActivePresentation(supabase, sessionId),
    getPublicLivePlaybackInfo(supabase, sessionId),
    // Not an access gate: tells BuyNowForm what to show this viewer.
    getCurrentUserProfile(),
    // Initial fetch; LiveViewerExperience keeps it live afterwards.
    getUpcomingListingsForLiveSession(supabase, sessionId),
  ])

  // Server-side for first paint only.
  const initialListingDetails = activePresentation
    ? await getPublishedListingById(supabase, activePresentation.listing_id)
    : null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">{session.title}</h1>
        <p className="text-muted-foreground text-sm">Live now</p>
      </div>

      <LiveViewerExperience
        sessionId={sessionId}
        initialActivePresentation={activePresentation}
        initialListingDetails={initialListingDetails}
        playbackInfo={playbackInfo}
        viewerRole={viewerProfile?.role ?? null}
        initialUpcomingListings={upcomingListings}
      />
    </div>
  )
}
