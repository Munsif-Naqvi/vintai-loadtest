import { cn } from "@/utils/utils"
import { EmptyState } from "@/components/ui/empty-state"
import { ListingCard } from "./listing-card"
import { ListingCarousel } from "./listing-carousel"
import type { ListingCardData } from "../types"
import type { ListingRating } from "@/features/reviews/types"

interface ListingGridProps {
  listings: ListingCardData[]
  coverUrlByListingId: Map<string, string>
  // Opt-in denser auto-fill grid (landing page preview), from `sm` up
  // only: below that, minmax(190px) fits one card on a phone, so it keeps
  // the normal 2-up grid.
  compact?: boolean
  // Homepage sections: below `sm` the cards become one horizontally
  // scrollable row of at most this many (the rest are hidden there); from
  // `sm` up, the catalogue's normal grid with every card.
  mobileCarouselLimit?: number
  // Names the carousel and its controls for assistive tech.
  carouselLabel?: string
  // Listings presented in a live session right now ("Live now" flag).
  liveListingIds?: ReadonlySet<string>
  // Card ratings (★ 4.8 (12)) by listing id; listings without reviews
  // are absent and show no rating.
  ratingByListingId?: ReadonlyMap<string, ListingRating>
  // Carousel only: grid columns from `lg` up (default 4).
  desktopColumns?: 3 | 4
  // Carousel only: extra row classes (see ListingCarousel).
  carouselRowClassName?: string
}

function BoxIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="16" height="14" rx="2" />
      <path d="M3 9h16" />
    </svg>
  )
}

export function ListingGrid({
  listings,
  coverUrlByListingId,
  compact,
  mobileCarouselLimit,
  carouselLabel = "Listings",
  liveListingIds,
  ratingByListingId,
  desktopColumns,
  carouselRowClassName,
}: ListingGridProps) {
  if (listings.length === 0) {
    return (
      <EmptyState
        icon={<BoxIcon />}
        title="Nothing published yet"
        description="Suppliers haven't listed any inventory yet. Check back soon."
      />
    )
  }

  if (mobileCarouselLimit !== undefined) {
    // Cards are ~44% wide on phones so the next one peeks in, signalling
    // the row scrolls. The row scrolls itself; the page never does.
    return (
      <ListingCarousel
        total={Math.min(listings.length, mobileCarouselLimit)}
        label={carouselLabel}
        desktopColumns={desktopColumns}
        rowClassName={carouselRowClassName}
      >
        {listings.map((listing, index) => (
          <div
            key={listing.id}
            className={cn(
              "w-[44%] shrink-0 snap-start sm:w-auto",
              index >= mobileCarouselLimit && "hidden sm:block"
            )}
          >
            <ListingCard
              listing={listing}
              coverUrl={coverUrlByListingId.get(listing.id) ?? null}
              isLive={liveListingIds?.has(listing.id) ?? false}
              rating={ratingByListingId?.get(listing.id) ?? null}
            />
          </div>
        ))}
      </ListingCarousel>
    )
  }

  return (
    <div
      className={cn(
        "grid gap-x-4 gap-y-7 content:gap-x-5 content:gap-y-8",
        compact
          ? "grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(190px,1fr))]"
          : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
      )}
    >
      {listings.map((listing) => (
        <ListingCard
          key={listing.id}
          listing={listing}
          coverUrl={coverUrlByListingId.get(listing.id) ?? null}
          isLive={liveListingIds?.has(listing.id) ?? false}
          rating={ratingByListingId?.get(listing.id) ?? null}
        />
      ))}
    </div>
  )
}