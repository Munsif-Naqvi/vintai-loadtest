import { cachePublic, PUBLIC_TAGS, publicSupabase } from '@/lib/cache/public-cache'
import type { ListingRating, SupplierRating } from '../types'
import { getListingRatings, getListingReviews, getSupplierRatings, getSupplierReviews } from './get-reviews'

// Cached, sign-in-free versions of the public review and rating queries
// used by the browsing pages (see lib/cache/public-cache.ts). Refreshed
// instantly by PUBLIC_TAGS.reviews when reviews are submitted.

const REVIEWS = [PUBLIC_TAGS.reviews] as const

export function getCachedListingReviews(listingId: string) {
  return cachePublic('listing-reviews', [listingId], REVIEWS, () => getListingReviews(publicSupabase(), listingId))
}

export function getCachedSupplierReviews(supplierId: string) {
  return cachePublic('supplier-reviews', [supplierId], REVIEWS, () => getSupplierReviews(publicSupabase(), supplierId))
}

// The originals return a Map: its entries are cached inside an object (so
// "no ratings yet" is cached too) and the Map rebuilt.
export async function getCachedListingRatings(listingIds: string[]): Promise<Map<string, ListingRating>> {
  const cached = await cachePublic('listing-ratings', [listingIds], REVIEWS, async () => ({
    entries: [...(await getListingRatings(publicSupabase(), listingIds)).entries()],
  }))
  return new Map(cached.entries)
}

export async function getCachedSupplierRatings(supplierIds: string[]): Promise<Map<string, SupplierRating>> {
  const cached = await cachePublic('supplier-ratings', [supplierIds], REVIEWS, async () => ({
    entries: [...(await getSupplierRatings(publicSupabase(), supplierIds)).entries()],
  }))
  return new Map(cached.entries)
}
