import Link from "next/link"
import { cn } from "@/utils/utils"
import { buttonVariants } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty-state"
import { ListingGrid } from "@/features/listings/components/listing-grid"
import { LiveSessionCard } from "@/features/live-sessions/components/live-session-card"
import { UpcomingLiveSessionCard } from "@/features/live-sessions/components/upcoming-live-session-card"
import type { LiveSessionWithPresenting } from "@/features/live-sessions/queries/get-live-sessions-with-presenting"
import type { PublicUpcomingLiveSessionSummary } from "@/features/live-sessions/queries/get-public-live-sessions"
import type { ListingSearchItem } from "@/features/listings/types"
import { SupplierAvatar, supplierDisplayName } from "./supplier-avatar"
import { SupplierStatusBadge } from "./supplier-status-badge"
import type { PublicSupplier } from "../types"
import { RatingSummary } from "@/features/reviews/components/rating-summary"
import type { ListingRating } from "@/features/reviews/types"

// Each section's data, or `ok: false` when its query failed (shown as an
// error, never as "nothing here").
export type SupplierProfileSessions =
  | { ok: true; live: LiveSessionWithPresenting | null; upcoming: PublicUpcomingLiveSessionSummary | null }
  | { ok: false }

export type SupplierProfileListings = { ok: true; items: ListingSearchItem[]; total: number } | { ok: false }

interface SupplierProfileProps {
  supplier: PublicSupplier
  sessions: SupplierProfileSessions
  listings: SupplierProfileListings
  coverUrlByListingId: Map<string, string>
  // /listings filtered to this supplier (same order as shown here).
  viewAllHref: string
  // Listings presented in a live session right now ("Live now" flag).
  liveListingIds?: ReadonlySet<string>
  // The supplier's own reviews (verified purchases), under the listings.
  reviews?: React.ReactNode
  // Header summary from the same supplier-review aggregate; null when the
  // supplier has no reviews (or it couldn't be loaded), so no zero shows.
  rating?: ListingRating | null
}

function SectionError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-muted-foreground text-sm">
      {children}
    </p>
  )
}

function SessionArea({ sessions }: { sessions: SupplierProfileSessions }) {
  if (!sessions.ok) {
    return <SectionError>Live session information couldn&apos;t be loaded right now. Please try again shortly.</SectionError>
  }
  if (sessions.live) {
    return (
      <div className="max-w-md">
        <LiveSessionCard
          sessionId={sessions.live.id}
          title={sessions.live.title}
          availability={sessions.live.availability}
          presenting={sessions.live.presenting}
          viewerCount={sessions.live.viewerCount}
        />
      </div>
    )
  }
  if (sessions.upcoming) {
    return (
      <div className="max-w-md">
        {/* The watch page shows a Scheduled session's start time until it goes live. */}
        <Link
          href={`/live/${sessions.upcoming.id}/watch`}
          className="group focus-visible:ring-ring block rounded-xl outline-none focus-visible:ring-3"
        >
          <UpcomingLiveSessionCard title={sessions.upcoming.title} scheduledStartAt={sessions.upcoming.scheduled_start_at} />
        </Link>
      </div>
    )
  }
  return <p className="text-muted-foreground text-sm">No live or upcoming sessions right now.</p>
}

// /suppliers/[id]: the supplier's public name and avatar, their live (or
// next upcoming) session, then a selection of their public listings.
export function SupplierProfile({
  supplier,
  sessions,
  listings,
  coverUrlByListingId,
  viewAllHref,
  liveListingIds,
  reviews,
  rating = null,
}: SupplierProfileProps) {
  const name = supplierDisplayName(supplier.display_name)
  const sessionHeading = sessions.ok && !sessions.live && sessions.upcoming ? "Upcoming session" : "Live session"

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <SupplierAvatar displayName={supplier.display_name} avatarUrl={supplier.avatar_url} size="large" />
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <h1 className="max-w-full truncate text-3xl font-extrabold content:text-4xl">{name}</h1>
          {rating && <RatingSummary average={rating.average} count={rating.count} variant="reviews" className="text-sm" />}
          {sessions.ok && <SupplierStatusBadge live={sessions.live} upcoming={sessions.upcoming} />}
        </div>
      </div>

      <section aria-labelledby="supplier-session-heading" className="flex flex-col gap-3">
        <h2 id="supplier-session-heading" className="text-lg font-bold">
          {supplier.display_name}&apos;s {sessionHeading}
        </h2>
        <SessionArea sessions={sessions} />
      </section>

      <section aria-labelledby="supplier-listings-heading" className="flex flex-col gap-3">
        <h2 id="supplier-listings-heading" className="text-lg font-bold">
          {supplier.display_name}&apos;s Listings
        </h2>
        {!listings.ok ? (
          <SectionError>Listings couldn&apos;t be loaded right now. Please try again shortly.</SectionError>
        ) : listings.items.length === 0 ? (
          <EmptyState title="No listings yet" description={`${name} has no published listings right now.`} />
        ) : (
          <>
            <ListingGrid listings={listings.items} coverUrlByListingId={coverUrlByListingId} liveListingIds={liveListingIds} />
            <Link href={viewAllHref} className={cn(buttonVariants({ variant: "ink", size: "lg" }), "w-full sm:w-auto sm:self-center")}>
              View all {listings.total} {listings.total === 1 ? "listing" : "listings"}
            </Link>
          </>
        )}
      </section>

      {reviews}
    </div>
  )
}
