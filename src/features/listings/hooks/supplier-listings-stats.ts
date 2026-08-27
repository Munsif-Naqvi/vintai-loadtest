import type { Listing } from '../types'

// Pure derivation over an already-fetched Listing[] (from getMyListings)
// — no new query, no new stored counter. "Items in stock" is the sum of
// available_quantity (the only real inventory unit in the domain — see
// docs/listings.md: pieces_per_bale is lot size, not a stock count) for
// listings where "available" is actually a meaningful concept
// (Published/OutOfStock). Draft/Archived listings are excluded from
// both figures, matching how they're already excluded from anything
// purchasable elsewhere in the app.
export interface SupplierListingStats {
  publishedCount: number
  itemsInStock: number
}

export function getListingStats(listings: Listing[]): SupplierListingStats {
  let publishedCount = 0
  let itemsInStock = 0

  for (const listing of listings) {
    if (listing.status === 'Published') {
      publishedCount += 1
    }
    if (listing.status === 'Published' || listing.status === 'OutOfStock') {
      itemsInStock += listing.available_quantity
    }
  }

  return { publishedCount, itemsInStock }
}