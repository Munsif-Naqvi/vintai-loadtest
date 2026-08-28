import Link from 'next/link'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonVariants } from '@/components/ui/button'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import {
  getOwnedLiveSession,
  getActivePresentation,
} from '@/features/presentations/queries/get-presenting-context'
import { getMyListings } from '@/features/listings/queries/get-my-listings'
import { getSelectedListingsForLiveSession } from '@/features/live-sessions/queries/get-selected-listings-for-live-session'
import { UpcomingListingsManager } from '@/features/live-sessions/components/upcoming-listings-manager'
import { SupplierLiveWorkspace } from '@/features/live-sessions/components/supplier-live-workspace'

interface PresentPageProps {
  params: Promise<{ sessionId: string }>
}

function AlertIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 6.5v4M10 14h.01" />
    </svg>
  )
}

// Supplier Live Workspace (Stage 10 UI migration). Every data-fetching
// call below is unchanged from before this migration — getOwnedLiveSession,
// getMyListings, getActivePresentation all still exist, still run the
// same queries, still enforce the same ownership/eligibility. Only how
// the fetched data is composed into UI changed: SupplierLiveWorkspace
// now owns the broadcast + control layout (see that component for the
// viewer-preview removal and mobile-first layout notes). The selection
// query itself did later change — see getSelectedListingsForLiveSession's
// own comment (Refinement 2, 2026-08-28).
export default async function PresentListingPage({ params }: PresentPageProps) {
  const { sessionId } = await params

  const profile = await getCurrentUserProfile()

  if (!profile) {
    return (
      <EmptyState
        icon={<AlertIcon />}
        title="Unable to load your profile"
        description="Try refreshing the page, or sign in again."
      />
    )
  }

  const supabase = await createClient()
  const session = await getOwnedLiveSession(supabase, sessionId, profile.id)

  if (!session) {
    return (
      <EmptyState
        icon={<AlertIcon />}
        title="This live session isn't available"
        description="It doesn't exist, or you don't have permission to manage it."
        action={
          <Link href="/supplier/live-sessions" className={buttonVariants({ variant: 'secondary' })}>
            Back to Live Sessions
          </Link>
        }
      />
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
  //
  // getSelectedListingsForLiveSession, not getUpcomingListingsForLiveSession
  // (Refinement 2, 2026-08-28): this panel is the supplier's OWN view of
  // their selection, so it must keep showing a listing after it's been
  // presented — otherwise it silently reappears as "available to add"
  // and clicking Add fails (the underlying selection row was never
  // removed). Viewers still get the presented-hiding behavior via
  // getUpcomingListingsForLiveSession elsewhere (the watch page); that
  // query is untouched here.
  const [allListings, upcomingListings] = await Promise.all([
    getMyListings(supabase, profile.id),
    session.status === 'Ended'
      ? Promise.resolve([])
      : getSelectedListingsForLiveSession(supabase, sessionId),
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
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Link
            href="/supplier/live-sessions"
            className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline"
          >
            ← Back to Live Sessions
          </Link>
          <h1 className="text-xl font-bold">{session.title}</h1>
          {session.status === 'Expired' ? (
            <>
              <p className="text-sm font-medium">Live session ended</p>
              <p className="text-muted-foreground text-sm">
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
            <p className="text-muted-foreground text-sm">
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
      </div>
    )
  }

  const activePresentation = await getActivePresentation(supabase, sessionId)

  // Bug fix (2026-08-19): present_listing() previously only checked
  // ownership, not status, so a Draft/Archived listing could be
  // presented even though no viewer could ever see it. presentableListings
  // (computed above, now shared with the pre-selection filter above too)
  // is exactly what's actually presentable here — unchanged from before
  // this migration.
  const activeListing = activePresentation
    ? (presentableListings.find((listing) => listing.id === activePresentation.listing_id) ?? null)
    : null

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Link
          href="/supplier/live-sessions"
          className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline"
        >
          ← Back to Live Sessions
        </Link>
        <h1 className="text-lg font-bold">{session.title}</h1>
      </div>

      <SupplierLiveWorkspace
        sessionId={sessionId}
        startedAt={session.started_at}
        activePresentationId={activePresentation?.id ?? null}
        activeListing={activeListing}
        presentableListings={presentableListings}
        hasAnyListings={allListings.length > 0}
        upcomingListings={upcomingListings}
        availableToSelect={availableToSelect}
      />
    </div>
  )
}
