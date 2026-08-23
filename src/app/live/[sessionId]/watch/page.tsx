import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import {
  getPublicLiveSession,
  getActivePresentation,
} from '@/features/presentations/queries/get-presenting-context'
import { getPublicLivePlaybackInfo } from '@/features/live-sessions/queries/get-public-live-playback-info'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { getSelectedListingsForLiveSession } from '@/features/live-sessions/queries/get-selected-listings-for-live-session'
import { LiveViewerExperience } from '@/features/live-sessions/components/live-viewer-experience'
 
interface WatchPageProps {
  params: Promise<{ sessionId: string }>
}
 
// Reseller-facing live viewer (Milestone E). Deliberately still minimal
// per that milestone's own scope note — listing browsing, Buy Now, order
// flow, etc. remain out of scope. This route only ever needed to become
// the entry point + initial (server-rendered) state; everything reactive
// (presentation switches, session ending, grading results) lives in
// LiveViewerExperience, a client component. No auth required: relies
// entirely on existing public RLS policies (live_sessions_select_public,
// presentations_select_public) for what it's allowed to read — the same
// visibility/security model already governing everything else here, not
// a new one introduced for this page.
export default async function WatchLiveSessionPage({ params }: WatchPageProps) {
  const { sessionId } = await params
  const supabase = await createClient()
 
  const session = await getPublicLiveSession(supabase, sessionId)
 
  if (!session || session.status !== 'Live') {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          This live session is not currently available.
        </p>
        <Link href="/" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          Back to marketplace
        </Link>
      </main>
    )
  }
 
  const [activePresentation, playbackInfo, viewerProfile, selectedListings] = await Promise.all([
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
    getSelectedListingsForLiveSession(supabase, sessionId),
  ])
 
  // Fetched server-side purely to avoid an extra client round-trip on
  // first paint — LiveViewerExperience takes over from here for any
  // subsequent presentation change.
  const initialListingDetails = activePresentation
    ? await getPublishedListingById(supabase, activePresentation.listing_id)
    : null
 
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← Back to marketplace
        </Link>
        <h1 className="text-2xl font-semibold">{session.title}</h1>
      </div>
 
      <LiveViewerExperience
        sessionId={sessionId}
        initialActivePresentation={activePresentation}
        initialListingDetails={initialListingDetails}
        playbackInfo={playbackInfo}
        viewerRole={viewerProfile?.role ?? null}
        initialSelectedListings={selectedListings}
      />
    </main>
  )
}
 
 
