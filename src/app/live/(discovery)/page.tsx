import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import {
  getCachedLiveListingIdsForSessions,
  withViewerCounts,
  getCachedLiveSessionsWithPresenting,
  getCachedPublicLiveSessions,
  getCachedPublicUpcomingLiveSessions,
} from '@/features/live-sessions/queries/cached'
import { LIVE_PAGE_LISTINGS_HREF, LIVE_PAGE_LISTINGS_LIMIT } from '@/features/listings/queries/get-live-page-listings'
import { getCachedListingCoversByIds, getCachedLivePageListings } from '@/features/listings/queries/cached'
import { ListingGrid } from '@/features/listings/components/listing-grid'
import { ListingRail } from '@/features/listings/components/listing-rail'
import { LiveDiscoverySections } from '@/features/live-sessions/components/live-discovery-sections'

const STORAGE_BUCKET = 'listing-media'
const BROWSE_HEADING_ID = 'live-browse-listings'

// Public Live discovery; relies on public RLS policies. Deliberately
// minimal: no search, filtering or pagination. "Browse Listings" is a
// bounded catalogue preview with a View All to /listings, shown whether or
// not any session is live or scheduled.
export default async function LiveSessionsDiscoveryPage() {
  const supabase = await createClient()

  const [liveResult, upcomingResult, listingsResult] = await Promise.all([
    getCachedPublicLiveSessions(),
    getCachedPublicUpcomingLiveSessions(),
    getCachedLivePageListings(),
  ])
  // A failed fetch shows nothing for that section, as before.
  const liveSessions = liveResult.ok ? liveResult.sessions : []
  const upcomingSessions = upcomingResult.ok ? upcomingResult.sessions : []

  const listings = listingsResult.ok ? listingsResult.listings : []
  const [liveSessionsWithPresenting, liveListingIds, covers] = await Promise.all([
    getCachedLiveSessionsWithPresenting(liveSessions).then(withViewerCounts),
    getCachedLiveListingIdsForSessions(liveSessions),
    // Covers only for the cards shown.
    getCachedListingCoversByIds(listings.map((listing) => listing.id)),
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

      {!listingsResult.ok ? (
        // A failed query is reported as such, never as an empty catalogue.
        <section aria-labelledby={BROWSE_HEADING_ID} className="flex flex-col gap-3">
          <h2 id={BROWSE_HEADING_ID} className="text-2xl font-bold content:text-3xl">
            Browse Listings
          </h2>
          <p role="alert" className="text-muted-foreground text-sm">
            Listings couldn&apos;t be loaded right now.{' '}
            <Link href={LIVE_PAGE_LISTINGS_HREF} className="text-foreground font-medium underline underline-offset-4">
              Browse all listings
            </Link>
          </p>
        </section>
      ) : listings.length === 0 ? (
        <section aria-labelledby={BROWSE_HEADING_ID} className="flex flex-col gap-3">
          <h2 id={BROWSE_HEADING_ID} className="text-2xl font-bold content:text-3xl">
            Browse Listings
          </h2>
          <ListingGrid listings={[]} coverUrlByListingId={coverUrlByListingId} />
        </section>
      ) : (
        <ListingRail
          id={BROWSE_HEADING_ID}
          title="Browse Listings"
          description="Buy straight from the catalogue, live or not."
          listings={listings}
          coverUrlByListingId={coverUrlByListingId}
          liveListingIds={liveListingIds}
          mobileLimit={LIVE_PAGE_LISTINGS_LIMIT}
          carouselLabel="Browse Listings"
          desktopColumns={3}
          viewAll={{ href: LIVE_PAGE_LISTINGS_HREF, label: 'View All Listings' }}
        />
      )}
    </div>
  )
}
