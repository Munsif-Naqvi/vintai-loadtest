import type { Listing } from '../types'

// Derived from getMyListings. Stock = sum of available_quantity
// (pieces_per_bale is lot size, not stock), counting Published/OutOfStock
// only.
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