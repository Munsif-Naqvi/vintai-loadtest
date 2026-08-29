import { createClient } from '@/lib/supabase/server'
import {
  getPublicLiveSessions,
  getPublicUpcomingLiveSessions,
} from '@/features/live-sessions/queries/get-public-live-sessions'
import { getLiveSessionsWithPresenting } from '@/features/live-sessions/queries/get-live-sessions-with-presenting'
import { getPublishedListings } from '@/features/listings/queries/get-published-listings'
import { getPublishedListingCovers } from '@/features/listings/queries/get-published-listing-covers'
import { ListingGrid } from '@/features/listings/components/listing-grid'
import { LiveDiscoverySections } from '@/features/live-sessions/components/live-discovery-sections'

const STORAGE_BUCKET = 'listing-media'

// Live Discovery (Stage 8). No auth required: relies entirely on the
// existing public RLS policies (live_sessions_select_public,
// presentations_select_public, listings_select_published) — same
// visibility model already governing the watch page and marketplace,
// not a new one introduced for this page. Still deliberately minimal
// per this feature's own scope note (see getPublicLiveSessions) — this
// is "the simplest reseller-facing way to see currently available
// public Live sessions," not a discovery/recommendation system; the
// Upcoming/Browse Listings sections below reuse existing public reads
// rather than adding search, filtering, or pagination.
export default async function LiveSessionsDiscoveryPage() {
  const supabase = await createClient()

  const [liveSessions, upcomingSessions, listings, covers] = await Promise.all([
    getPublicLiveSessions(supabase),
    getPublicUpcomingLiveSessions(supabase),
    getPublishedListings(supabase),
    getPublishedListingCovers(supabase),
  ])

  // "Now presenting" per live session — Refinement 9 (2026-08-28):
  // extracted into getLiveSessionsWithPresenting so the homepage's own
  // smaller preview can reuse the exact same composition instead of a
  // second copy of it. Behavior/output here is unchanged: still the same
  // getActivePresentation + getPublishedListingById reads, run for every
  // currently live session on this page (the homepage only ever runs
  // this for its own small sliced subset, not all of them).
  const liveSessionsWithPresenting = await getLiveSessionsWithPresenting(supabase, liveSessions)

  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-xl font-bold">Live Now</h1>
        <p className="text-muted-foreground text-sm">
          What can I watch and buy right now?
        </p>
      </div>

      <LiveDiscoverySections liveSessions={liveSessionsWithPresenting} upcomingSessions={upcomingSessions} />

      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <span className="bg-muted-foreground h-3 w-1 rounded-full" />
          <h2 className="text-muted-foreground text-xs font-bold tracking-wide uppercase">
            Browse Listings
          </h2>
        </div>
        <ListingGrid listings={listings} coverUrlByListingId={coverUrlByListingId} />
      </section>
    </div>
  )
}
