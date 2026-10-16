import { createClient } from '@/lib/supabase/server'
import {
  getPublicLiveSessions,
  getPublicUpcomingLiveSessions,
} from '@/features/live-sessions/queries/get-public-live-sessions'
import { getLiveSessionsWithPresenting } from '@/features/live-sessions/queries/get-live-sessions-with-presenting'
import { getLiveListingIdsForSessions } from '@/features/live-sessions/queries/get-live-listings'
import { getPublishedListings } from '@/features/listings/queries/get-published-listings'
import { getPublishedListingCovers } from '@/features/listings/queries/get-published-listing-covers'
import { ListingGrid } from '@/features/listings/components/listing-grid'
import { LiveDiscoverySections } from '@/features/live-sessions/components/live-discovery-sections'

const STORAGE_BUCKET = 'listing-media'

// Public Live discovery; relies on public RLS policies. Deliberately
// minimal: no search, filtering or pagination.
export default async function LiveSessionsDiscoveryPage() {
  const supabase = await createClient()

  const [liveSessions, upcomingSessions, listings, covers] = await Promise.all([
    getPublicLiveSessions(supabase),
    getPublicUpcomingLiveSessions(supabase),
    getPublishedListings(supabase),
    getPublishedListingCovers(supabase),
  ])

  const [liveSessionsWithPresenting, liveListingIds] = await Promise.all([
    getLiveSessionsWithPresenting(supabase, liveSessions),
    getLiveListingIdsForSessions(supabase, liveSessions),
  ])

  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold content:text-4xl">Live Now</h1>
        <p className="text-muted-foreground text-sm">
          What can I watch and buy right now?
        </p>
      </div>

      <LiveDiscoverySections liveSessions={liveSessionsWithPresenting} upcomingSessions={upcomingSessions} />

      <section className="flex flex-col gap-3">
        <h2 className="text-2xl font-bold content:text-3xl">Browse Listings</h2>
        <ListingGrid listings={listings} coverUrlByListingId={coverUrlByListingId} liveListingIds={liveListingIds} />
      </section>
    </div>
  )
}
