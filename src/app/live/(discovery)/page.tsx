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
