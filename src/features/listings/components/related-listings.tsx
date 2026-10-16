import { ListingRail } from "./listing-rail"
import { buildSearchHref } from "../validation/search-listings"
import { buildSimilarHref, LISTING_PAGE_SECTION_LIMIT } from "../validation/similar-listings"
import type { ListingCardData } from "../types"

interface RelatedListingsProps {
  listingId: string
  supplier: { id: string; displayName: string | null }
  // Other public listings from the same supplier (current one excluded).
  moreFromSupplier: ListingCardData[]
  // Similar public listings across suppliers (current one excluded).
  similar: ListingCardData[]
  coverUrlByListingId: Map<string, string>
  liveListingIds?: ReadonlySet<string>
}

// The listing page's "More from this supplier" then "Similar items". Each
// section is left out when it has nothing to show (or its query failed):
// no empty states, no padding with weaker listings.
export function RelatedListings({
  listingId,
  supplier,
  moreFromSupplier,
  similar,
  coverUrlByListingId,
  liveListingIds,
}: RelatedListingsProps) {
  if (moreFromSupplier.length === 0 && similar.length === 0) return null

  const supplierName = supplier.displayName ?? "this supplier"

  return (
    <div className="mt-12 flex min-w-0 flex-col gap-14 border-t border-border pt-10 content:mt-16 content:gap-16">
      {moreFromSupplier.length > 0 && (
        <ListingRail
          id="listing-more-from-supplier"
          title={`More from ${supplierName}`}
          listings={moreFromSupplier.slice(0, LISTING_PAGE_SECTION_LIMIT)}
          coverUrlByListingId={coverUrlByListingId}
          liveListingIds={liveListingIds}
          mobileLimit={LISTING_PAGE_SECTION_LIMIT}
          carouselLabel={`More from ${supplierName}`}
          viewAll={{
            href: buildSearchHref({ supplierId: supplier.id }),
            label: supplier.displayName ? `View All from ${supplier.displayName}` : "View All from this supplier",
          }}
        />
      )}
      {similar.length > 0 && (
        <ListingRail
          id="listing-similar-items"
          title="Similar items"
          description="Comparable stock from across VintAI's suppliers."
          listings={similar.slice(0, LISTING_PAGE_SECTION_LIMIT)}
          coverUrlByListingId={coverUrlByListingId}
          liveListingIds={liveListingIds}
          mobileLimit={LISTING_PAGE_SECTION_LIMIT}
          carouselLabel="Similar items"
          viewAll={{ href: buildSimilarHref(listingId), label: "View All Similar Items" }}
        />
      )}
    </div>
  )
}
