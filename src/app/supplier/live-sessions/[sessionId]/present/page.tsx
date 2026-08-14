import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import {
  getOwnedLiveSession,
  getActivePresentation,
} from '@/features/presentations/queries/get-presenting-context'
import { getMyListings } from '@/features/listings/queries/get-my-listings'
import { PresentListingButton } from '@/features/presentations/components/present-listing-button'
import { RunGradingButton } from '@/features/grading-jobs/components/run-grading-button'
import { ViewBroadcastDetailsButton } from '@/features/live-sessions/components/view-broadcast-details-button'
import { getLivePlaybackInfo } from '@/features/live-sessions/queries/get-live-playback-info'
import { CloudflareStreamPlayer } from '@/features/live-sessions/components/cloudflare-stream-player'
import { BrowserBroadcaster } from '@/features/live-sessions/components/browser-broadcaster'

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
          This live session doesn&apos;t exist, or you don&apos;t have permission to manage it.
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

  if (session.status !== 'Live') {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          This session is currently {session.status}. You can only present listings while a
          session is Live.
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

  const [listings, activePresentation, playbackInfo] = await Promise.all([
    getMyListings(supabase, profile.id),
    getActivePresentation(supabase, sessionId),
    getLivePlaybackInfo(supabase, sessionId, profile.id),
  ])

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
        <p className="text-sm text-muted-foreground">
          Select a listing to present. Selecting a new listing ends the currently
          presented one.
        </p>
        <ViewBroadcastDetailsButton sessionId={sessionId} />
      </div>

      {/* Primary supplier broadcast path (Milestone C) — browser
          camera/mic direct to Cloudflare. The RTMPS/OBS credentials
          above remain available as a fallback for suppliers who prefer
          a dedicated broadcaster app; neither replaces the other. */}
      <BrowserBroadcaster sessionId={sessionId} />

      {playbackInfo.status === 'ready' && (
        <CloudflareStreamPlayer videoUid={playbackInfo.videoUid} />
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

      {activePresentation && <RunGradingButton liveSessionId={sessionId} />}

      {listings.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          You don&apos;t have any listings yet.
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