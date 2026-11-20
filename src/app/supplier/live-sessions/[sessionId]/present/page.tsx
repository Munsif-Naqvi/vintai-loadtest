import Link from 'next/link'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonVariants } from '@/components/ui/button'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getActivePresentation } from '@/features/presentations/queries/get-presenting-context'
import { getLiveSessionTiming } from '@/features/live-sessions/server/session-timing-core'
import { getMyListings } from '@/features/listings/queries/get-my-listings'
import { getSelectedListingsForLiveSession } from '@/features/live-sessions/queries/get-selected-listings-for-live-session'
import { UpcomingListingsManager } from '@/features/live-sessions/components/upcoming-listings-manager'
import { SupplierLiveWorkspace } from '@/features/live-sessions/components/supplier-live-workspace'
import { liveRoomSocketUrl } from '@/lib/live-rooms/client'
import { deriveExpiryReason, type SessionExpiryReason } from '@/features/live-sessions/broadcast-lifecycle'

// Why an Expired session closed — read back from its timestamps, since
// 'Expired' already means "closed automatically" (2026-10-12).
const EXPIRY_MESSAGES: Record<SessionExpiryReason, { title: string; body: string }> = {
  startup_timeout: {
    title: 'Startup window expired',
    body: 'Broadcasting didn’t start before the startup deadline (3 minutes after activation, or 5 minutes with the extension), so this session was closed and never shown to buyers as live. You can start another session.',
  },
  max_duration: {
    title: 'Maximum broadcast time reached',
    body: 'This session reached its 60-minute maximum broadcast duration and ended automatically.',
  },
  connection_lost: {
    title: 'Broadcast connection lost',
    body: 'The broadcast was interrupted and didn’t reconnect within 90 seconds, so the session ended.',
  },
  not_started: {
    title: 'Session not started in time',
    body: 'This session wasn’t started within 12 hours of its scheduled time.',
  },
}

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

// Supplier Live Workspace page.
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
  // profile.id is the auth user id (users.id references auth.users).
  const sessionTiming = await getLiveSessionTiming({ supabase, user: { id: profile.id } }, sessionId)

  if (!sessionTiming.ok) {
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

  const { session, timing } = sessionTiming

  // Fetched before the Live check: suppliers can curate upcoming listings
  // while Scheduled. Uses getSelectedListingsForLiveSession (the full
  // selection, including presented items) rather than the viewer query,
  // so a presented listing doesn't reappear as "available to add".
  const [allListings, upcomingListings] = await Promise.all([
    getMyListings(supabase, profile.id),
    session.status === 'Ended'
      ? Promise.resolve([])
      : getSelectedListingsForLiveSession(supabase, sessionId),
  ])

  // Published or OutOfStock, matching the selection RLS and present_listing().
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
          <h1 className="text-3xl font-extrabold content:text-4xl">{session.title}</h1>
          {session.status === 'Expired' ? (
            <>
              <p className="text-sm font-medium">{EXPIRY_MESSAGES[deriveExpiryReason(session)].title}</p>
              <p className="text-muted-foreground text-sm">
                {EXPIRY_MESSAGES[deriveExpiryReason(session)].body} Broadcasting, grading, and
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
              are only available once it&apos;s Live.
            </p>
          )}
        </div>

        {/* Curation is available while Scheduled; hidden once Ended. */}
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
        roomUrl={liveRoomSocketUrl()}
        timing={{
          startedAt: timing.startedAt,
          broadcastStartedAt: timing.broadcastStartedAt,
          broadcastLastSeenAt: timing.broadcastLastSeenAt,
          startupExtendedAt: timing.startupExtendedAt,
          serverNow: timing.serverNow,
        }}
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
