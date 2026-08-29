import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getPublishedListings } from '@/features/listings/queries/get-published-listings'
import { getPublishedListingCovers } from '@/features/listings/queries/get-published-listing-covers'
import { ListingGrid } from '@/features/listings/components/listing-grid'
import {
  getPublicLiveSessions,
  getPublicUpcomingLiveSessions,
} from '@/features/live-sessions/queries/get-public-live-sessions'
import { getLiveSessionsWithPresenting } from '@/features/live-sessions/queries/get-live-sessions-with-presenting'
import { LiveDiscoverySections } from '@/features/live-sessions/components/live-discovery-sections'
import { buttonVariants } from '@/components/ui/button'

const STORAGE_BUCKET = 'listing-media'
const LISTINGS_PREVIEW_COUNT = 12
const LIVE_SESSIONS_PREVIEW_COUNT = 3

// Refinement 9 (2026-08-28): this is now a discovery/landing page, not
// the full catalogue — the full catalogue moved to /listings verbatim
// (see that page's own comment), and the full live/upcoming catalogue
// remains exactly where it already was, at /live. This page only ever
// shows small previews of each, both pointing at their own dedicated
// page via a clear CTA, per this refinement's explicit goal: reuse the
// existing discovery surfaces rather than duplicating them here.
//
// Public route: not under /supplier/* or /reseller/*, so the Proxy's
// authentication boundary does not apply here, and this page does not
// depend on the current user or session in any way — unchanged from
// before this refinement.
export default async function HomePage() {
  const supabase = await createClient()

  const [listings, covers, liveSessions, upcomingSessions] = await Promise.all([
    // Refinement 9: passes a limit rather than fetching the full
    // catalogue and slicing it here — same status filter/column
    // list/ordering as /listings' own unlimited call, just capped.
    getPublishedListings(supabase, LISTINGS_PREVIEW_COUNT),
    getPublishedListingCovers(supabase),
    getPublicLiveSessions(supabase),
    getPublicUpcomingLiveSessions(supabase),
  ])

  // Sliced BEFORE the per-session "now presenting" lookup below, not
  // after — so this preview only ever pays for that lookup on the
  // handful of sessions it actually shows, not the full live/upcoming
  // catalogue /live itself fetches.
  const liveSessionsPreview = liveSessions.slice(0, LIVE_SESSIONS_PREVIEW_COUNT)
  const upcomingSessionsPreview = upcomingSessions.slice(0, LIVE_SESSIONS_PREVIEW_COUNT)

  const liveSessionsWithPresenting = await getLiveSessionsWithPresenting(supabase, liveSessionsPreview)

  // listing_id -> public cover URL, same pattern /listings and /live both
  // already use. getPublishedListingCovers isn't limited to the preview
  // set — it's already a small, cheap bulk read (Published-only cover
  // rows, not full listing rows) with no per-listing query of its own,
  // so restricting it further isn't worth a second query shape just for
  // this page.
  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  const hasLiveOrUpcoming = liveSessionsPreview.length > 0 || upcomingSessionsPreview.length > 0

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">Live &amp; Upcoming</h1>
            <p className="text-muted-foreground text-sm">
              What&apos;s streaming right now, and what&apos;s coming up.
            </p>
          </div>
          <Link href="/live" className={buttonVariants({ variant: 'outline' })}>
            See all live sessions
          </Link>
        </div>

        {/* No empty state here on purpose (unlike /live's own "No one is
            live right now" card): the CTA above already gets a reseller
            to the dedicated page, which handles that empty state
            properly — a landing page skipping this section entirely when
            there's nothing to preview reads as cleaner than an empty
            card whose own copy ("browse everything below") wouldn't even
            match what's actually below on this page. */}
        {hasLiveOrUpcoming && (
          <LiveDiscoverySections
            liveSessions={liveSessionsWithPresenting}
            upcomingSessions={upcomingSessionsPreview}
          />
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Listings</h2>
            <p className="text-muted-foreground text-sm">
              A preview of what&apos;s available across VintAI&apos;s suppliers.
            </p>
          </div>
          <Link href="/listings" className={buttonVariants()}>
            Browse Listings
          </Link>
        </div>

        <ListingGrid listings={listings} coverUrlByListingId={coverUrlByListingId} />
      </section>
    </div>
  )
}
