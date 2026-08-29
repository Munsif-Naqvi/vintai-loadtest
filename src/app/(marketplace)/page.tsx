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

// Landing/discovery page for `/`. The full listings catalogue lives at
// /listings and the full live/upcoming catalogue at /live (see those
// pages' own comments) — this page only ever shows small previews of
// each, pointing at their dedicated page via a clear CTA.
//
// Public route: not under /supplier/* or /reseller/*, so the Proxy's
// authentication boundary does not apply here. It DOES now read the
// current user's profile (via the same getCurrentUserProfile() AppShell
// already uses) to decide which marketing bands to render — signed-out
// visitors get the full hero/How it works/reseller-pitch experience,
// signed-in visitors get a reduced, discovery-focused version. This is a
// deliberate change from the page's previous session-independent
// behavior. No new role/account behavior is introduced: a signed-in
// supplier and a signed-in reseller see the same reduced page — only
// signed-in-vs-signed-out is distinguished, matching what the approved
// landing-page design calls for.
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

  // Sliced BEFORE the per-session "now presenting" lookup below, not
  // after — so this preview only ever pays for that lookup on the
  // handful of sessions it actually shows, not the full live/upcoming
  // catalogue /live itself fetches.
  const liveSessionsPreview = liveSessions.slice(0, LIVE_SESSIONS_PREVIEW_COUNT)
  const upcomingSessionsPreview = upcomingSessions.slice(0, LIVE_SESSIONS_PREVIEW_COUNT)

  const liveSessionsWithPresenting = await getLiveSessionsWithPresenting(supabase, liveSessionsPreview)

  // listing_id -> public cover URL, same pattern /listings and /live both
  // already use. getPublishedListingCovers isn't limited to the preview
  // set — it's already a small, cheap bulk read (Published/OutOfStock
  // cover rows, not full listing rows) with no per-listing query of its
  // own, so restricting it further isn't worth a second query shape just
  // for this page.
  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  const hasLiveOrUpcoming = liveSessionsPreview.length > 0 || upcomingSessionsPreview.length > 0

  return (
    // AppShell renders <main> unconstrained on this page whenever
    // there's no profile (see (marketplace)/layout.tsx's
    // `fullBleedMain={!profile}`), specifically so HeroSection can be a
    // genuinely unconstrained child of it and render truly full-bleed —
    // no CSS/JS trick fighting a fixed-width ancestor from the outside
    // (see that component's own comment on why those didn't hold up).
    // Every other section on this page still needs the normal reading
    // width, so when isSignedOut this wrapper re-applies the exact
    // constraint <main> would otherwise have provided
    // (mx-auto max-w-6xl px-4 py-6 content:px-6 content:py-7); when
    // signed in, <main> already applies it, so the wrapper adds nothing
    // extra (avoiding doubled padding).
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
                What&apos;s streaming right now, and what&apos;s coming up — free to watch, no
                account needed.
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
              compact
            />
          )}
        </section>

        <section id="listings" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">Fresh Listings</h2>
              <p className="text-muted-foreground text-sm">
                A preview of what&apos;s available across VintAI&apos;s suppliers.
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

        <SupplierBand />
      </div>
    </>
  )
}
