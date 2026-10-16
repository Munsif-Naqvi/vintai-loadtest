import { cn } from "@/utils/utils"
import { EmptyState } from "@/components/ui/empty-state"
import { ListingCard } from "./listing-card"
import type { ListingCardData } from "../types"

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
}

function BoxIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="16" height="14" rx="2" />
      <path d="M3 9h16" />
    </svg>
  )
}

export function ListingGrid({ listings, coverUrlByListingId, compact, mobileCarouselLimit }: ListingGridProps) {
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
    return (
      // Cards are ~44% wide on phones so the next one peeks in, signalling
      // the row scrolls. The row scrolls itself; the page never does.
      <div className="flex snap-x snap-proximity gap-3 overflow-x-auto overscroll-x-contain pb-2 sm:grid sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:pb-0 lg:grid-cols-4">
        {listings.map((listing, index) => (
          <div
            key={listing.id}
            className={cn(
              "w-[44%] shrink-0 snap-start sm:w-auto",
              index >= mobileCarouselLimit && "hidden sm:block"
            )}
          >
            <ListingCard listing={listing} coverUrl={coverUrlByListingId.get(listing.id) ?? null} />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div
      className={cn(
        "grid gap-4",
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
        />
      ))}
    </div>
  )
}