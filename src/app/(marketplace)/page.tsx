import Link from 'next/link'
import { cn } from '@/utils/utils'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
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
import { HeroSection } from '@/features/landing/components/hero-section'
import { HowItWorks } from '@/features/landing/components/how-it-works'
import { ResellerPitch } from '@/features/landing/components/reseller-pitch'
import { SupplierBand } from '@/features/landing/components/supplier-band'

const STORAGE_BUCKET = 'listing-media'
const LISTINGS_PREVIEW_COUNT = 12
const LIVE_SESSIONS_PREVIEW_COUNT = 3

// Landing page: small previews of /listings and /live. Public route.
// Signed-out visitors get the full marketing bands; signed-in users (any
// role) get a reduced, discovery-focused page.
export default async function HomePage() {
  const supabase = await createClient()

  const [profile, listings, covers, liveSessions, upcomingSessions] = await Promise.all([
    getCurrentUserProfile(),
    getPublishedListings(supabase, LISTINGS_PREVIEW_COUNT),
    getPublishedListingCovers(supabase),
    getPublicLiveSessions(supabase),
    getPublicUpcomingLiveSessions(supabase),
  ])

  const isSignedOut = profile === null

  // Slice before the "now presenting" lookup so it only runs for previewed sessions.
  const liveSessionsPreview = liveSessions.slice(0, LIVE_SESSIONS_PREVIEW_COUNT)
  const upcomingSessionsPreview = upcomingSessions.slice(0, LIVE_SESSIONS_PREVIEW_COUNT)

  const liveSessionsWithPresenting = await getLiveSessionsWithPresenting(supabase, liveSessionsPreview)

  // Not limited to the preview set: it's already one cheap bulk read.
  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  const hasLiveOrUpcoming = liveSessionsPreview.length > 0 || upcomingSessionsPreview.length > 0

  return (
    // When signed out, <main> is unconstrained (fullBleedMain) so the hero
    // can be full-bleed; this wrapper re-applies the normal container to
    // the other sections. Signed in, <main> already applies it.
    <>
      {isSignedOut && <HeroSection liveSessionCount={liveSessions.length} />}

      <div
        className={cn(
          'flex flex-col gap-10',
          isSignedOut && 'mx-auto w-full max-w-6xl px-4 py-6 content:px-6 content:py-7'
        )}
      >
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

          {/* No empty state on purpose: the section is simply omitted and
              /live handles its own empty state. */}
          {hasLiveOrUpcoming && (
            <LiveDiscoverySections
              liveSessions={liveSessionsWithPresenting}
              upcomingSessions={upcomingSessionsPreview}
              compact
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
