import Link from 'next/link'
import { cn } from '@/utils/utils'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { getHomepageListingSections } from '@/features/listings/queries/get-homepage-listing-sections'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { HomepageListingSections } from '@/features/listings/components/homepage-listing-sections'
import {
  fetchPublicLiveSessions,
  fetchPublicUpcomingLiveSessions,
} from '@/features/live-sessions/queries/get-public-live-sessions'
import { getLiveSessionsWithPresenting } from '@/features/live-sessions/queries/get-live-sessions-with-presenting'
import { getLiveListingIdsForSessions } from '@/features/live-sessions/queries/get-live-listings'
import { getPublicBrands } from '@/features/listings/queries/get-public-brands'
import { buildSearchHref } from '@/features/listings/validation/search-listings'
import { LiveDiscoverySections } from '@/features/live-sessions/components/live-discovery-sections'
import { buttonVariants } from '@/components/ui/button'
import { ListingSearchBox } from '@/features/listings/components/listing-search-box'
import { HeroSection } from '@/features/landing/components/hero-section'
import { HowItWorks } from '@/features/landing/components/how-it-works'
import { ResellerPitch } from '@/features/landing/components/reseller-pitch'
import { SupplierBand } from '@/features/landing/components/supplier-band'

const STORAGE_BUCKET = 'listing-media'
const LIVE_SESSIONS_PREVIEW_COUNT = 3
const HOMEPAGE_BRAND_COUNT = 10

export default async function HomePage() {
  const supabase = await createClient()

  const [profile, listingSections, liveResult, upcomingResult, brandsResult] = await Promise.all([
    getCurrentUserProfile(),
    getHomepageListingSections(supabase),
    fetchPublicLiveSessions(supabase),
    fetchPublicUpcomingLiveSessions(supabase),
    getPublicBrands(supabase, HOMEPAGE_BRAND_COUNT),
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

  // One batched cover lookup for every listing the sections show (a
  // listing can appear in New Arrivals and its category).
  const shownListingIds = [
    ...new Set(
      [listingSections.newArrivals, ...listingSections.categories].flatMap(
        (section) => section?.listings.map((listing) => listing.id) ?? []
      )
    ),
  ]

  // Live listing ids come from every live session, not just the preview,
  // so any presented listing in the rows below gets its "Live now" flag.
  const [liveSessionsWithPresenting, covers, liveListingIds] = await Promise.all([
    getLiveSessionsWithPresenting(supabase, liveSessionsPreview),
    getListingCoversByIds(supabase, shownListingIds),
    getLiveListingIdsForSessions(supabase, liveSessions),
  ])

  // A failed brand lookup just hides the chips.
  const brands = brandsResult.ok ? brandsResult.brands : []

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
          'flex flex-col gap-14 content:gap-16',
          isSignedOut && 'mx-auto w-full max-w-6xl px-4 py-8 content:px-6 content:py-12'
        )}
      >
        {/* Same search box as /listings; submitting opens /listings?q=... */}
        <section aria-labelledby="home-search-heading" className="flex flex-col gap-4">
          <h2 id="home-search-heading" className="text-2xl font-bold content:text-3xl">
            Find stock
          </h2>
          <div className="max-w-3xl">
            <ListingSearchBox size="large" />
          </div>
          {brands.length > 0 && (
            <nav aria-label="Brands on VintAI" className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
              <p className="text-muted-foreground text-sm">Brands on VintAI</p>
              <ul className="scrollbar-none relative -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
                {brands.map((brand) => (
                  <li key={brand.name} className="shrink-0">
                    <Link
                      href={buildSearchHref({ query: brand.name })}
                      className="bg-muted hover:bg-primary-muted hover:text-primary flex h-10 items-center rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors"
                    >
                      {brand.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </section>

        <section id="live" className="flex flex-col gap-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-2xl font-bold content:text-3xl">Live & Upcoming</h2>
              <p className="text-muted-foreground text-sm content:text-[15px]">
                What's streaming right now, and what's coming up.
              </p>
            </div>
            <Link href="/live" className={buttonVariants({ variant: 'outline', className: 'hidden sm:inline-flex' })}>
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

          <Link href="/live" className={buttonVariants({ variant: 'outline', size: 'lg', className: 'w-full sm:hidden' })}>
            See all live sessions
          </Link>
        </section>

        <HomepageListingSections
          sections={listingSections}
          coverUrlByListingId={coverUrlByListingId}
          liveListingIds={liveListingIds}
        />

        {isSignedOut && <HowItWorks />}
        {isSignedOut && (
          <div className="flex flex-col gap-4">
            <ResellerPitch />
            <SupplierBand />
          </div>
        )}
      </div>
    </>
  )
}
