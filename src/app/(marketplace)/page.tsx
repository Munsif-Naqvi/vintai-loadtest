import Link from 'next/link'
import { cn } from '@/utils/utils'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { getPublishedListings } from '@/features/listings/queries/get-published-listings'
import { getPublishedListingCovers } from '@/features/listings/queries/get-published-listing-covers'
import { ListingGrid } from '@/features/listings/components/listing-grid'
import {
  fetchPublicLiveSessions,
  fetchPublicUpcomingLiveSessions,
} from '@/features/live-sessions/queries/get-public-live-sessions'
import { getLiveSessionsWithPresenting } from '@/features/live-sessions/queries/get-live-sessions-with-presenting'
import { LiveDiscoverySections } from '@/features/live-sessions/components/live-discovery-sections'
import { buttonVariants } from '@/components/ui/button'
import { ListingSearchBox } from '@/features/listings/components/listing-search-box'
import { HeroSection } from '@/features/landing/components/hero-section'
import { HowItWorks } from '@/features/landing/components/how-it-works'
import { ResellerPitch } from '@/features/landing/components/reseller-pitch'
import { SupplierBand } from '@/features/landing/components/supplier-band'

const STORAGE_BUCKET = 'listing-media'
const LISTINGS_PREVIEW_COUNT = 12
const LIVE_SESSIONS_PREVIEW_COUNT = 3

export default async function HomePage() {
  const supabase = await createClient()

  const [profile, listings, covers, liveResult, upcomingResult] = await Promise.all([
    getCurrentUserProfile(),
    getPublishedListings(supabase, LISTINGS_PREVIEW_COUNT),
    getPublishedListingCovers(supabase),
    fetchPublicLiveSessions(supabase),
    fetchPublicUpcomingLiveSessions(supabase),
  ])

  // A failed fetch renders exactly as before (nothing for that section);
  // only a successful, empty fetch gets that section's empty state below.
  const liveSessions = liveResult.ok ? liveResult.sessions : []
  const upcomingSessions = upcomingResult.ok ? upcomingResult.sessions : []

  const isSignedOut = profile === null

  // Sliced BEFORE the per-session "now presenting" lookup below, not
  // after — so this preview only ever pays for that lookup on the
  // handful of sessions it actually shows, not the full live/upcoming
  // catalogue /live itself fetches.
  const liveSessionsPreview = liveSessions.slice(0, LIVE_SESSIONS_PREVIEW_COUNT)
  const upcomingSessionsPreview = upcomingSessions.slice(0, LIVE_SESSIONS_PREVIEW_COUNT)

  const liveSessionsWithPresenting = await getLiveSessionsWithPresenting(supabase, liveSessionsPreview)

 
  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  const hasLiveOrUpcoming = liveResult.ok || upcomingResult.ok

  return (

    <>
      {isSignedOut && <HeroSection liveSessionCount={liveSessions.filter((session) => session.availability === 'live').length} />}

      <div
        className={cn(
          'flex flex-col gap-10',
          isSignedOut && 'mx-auto w-full max-w-6xl px-4 py-6 content:px-6 content:py-7'
        )}
      >
        {/* Same search box as /listings; submitting opens /listings?q=... */}
        <section aria-labelledby="home-search-heading" className="flex flex-col gap-2">
          <h2 id="home-search-heading" className="text-xl font-bold">
            Find stock
          </h2>
          <ListingSearchBox size="large" />
        </section>

        <section id="live" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">Live & Upcoming</h2>
              <p className="text-muted-foreground text-sm">
                What's streaming right now, and what's coming up.
              </p>
            </div>
            <Link href="/live" className={buttonVariants({ variant: 'outline' })}>
              See all live sessions
            </Link>
          </div>

          {/* Live and Upcoming are evaluated independently: each shows its
              own compact empty state when its fetch succeeded with nothing
              to preview (not /live's combined "No one is live right now"
              card, whose "browse everything below" copy doesn't match this
              page). A section whose fetch failed is left out, as before. */}
          {hasLiveOrUpcoming && (
            <LiveDiscoverySections
              liveSessions={liveSessionsWithPresenting}
              upcomingSessions={upcomingSessionsPreview}
              compact
              sectionEmptyStates={{ live: liveResult.ok, upcoming: upcomingResult.ok }}
            />
          )}
        </section>

        <section id="listings" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">Fresh Listings</h2>
              <p className="text-muted-foreground text-sm">
                A preview of what's available across VintAI's suppliers.
              </p>
            </div>
            <Link href="/listings" className={buttonVariants()}>
              Browse Listings
            </Link>
          </div>

          <ListingGrid listings={listings} coverUrlByListingId={coverUrlByListingId} compact />
        </section>

        {isSignedOut && <HowItWorks />}
        {isSignedOut && <ResellerPitch />}
        {isSignedOut && <SupplierBand />}
      </div>
    </>
  )
}
