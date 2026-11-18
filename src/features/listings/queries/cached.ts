import { cachePublic, PUBLIC_TAGS, publicSupabase } from '@/lib/cache/public-cache'
import type { ListingSearchInput } from '../validation/search-listings'
import type { SimilarModeParams } from '../validation/similar-listings'
import { getAvailableCuratedBrands } from './get-available-curated-brands'
import { getHomepageListingSections, type HomepageListingSections } from './get-homepage-listing-sections'
import { getListingCoversByIds } from './get-listing-covers-by-ids'
import { getListingMedia } from './get-listing-media'
import { getLivePageListings } from './get-live-page-listings'
import { getMoreFromSupplier } from './get-more-from-supplier'
import { getPublishedListingWithSupplier } from './get-published-listing-by-id'
import { getSearchPageData } from './get-search-page-data'
import { getSimilarListings } from './get-similar-listings'
import { getSimilarPageData } from './get-similar-page-data'
import { getSupplierListingPreviews, type SupplierListingPreviewsResult } from './get-supplier-listing-previews'
import { searchListings } from './search-listings'
import type { ListingCardData } from '../types'

// Cached, sign-in-free versions of the public listing queries used by the
// browsing pages (see lib/cache/public-cache.ts for what may be cached and
// how it is refreshed). Same results as the originals called with an
// anon client; refreshed instantly by PUBLIC_TAGS.listings.

const LISTINGS = [PUBLIC_TAGS.listings] as const
// Seller names and avatars appear on listing cards and pages.
const LISTINGS_AND_SUPPLIERS = [PUBLIC_TAGS.listings, PUBLIC_TAGS.suppliers] as const

export function getCachedHomepageListingSections() {
  return cachePublic(
    'homepage-listing-sections',
    [],
    LISTINGS_AND_SUPPLIERS,
    () => getHomepageListingSections(publicSupabase()),
    // Partial failures are reported per section; only a complete result is shared.
    (v: HomepageListingSections) => v.newArrivals !== null && v.failedCategories.length === 0
  )
}

export function getCachedAvailableCuratedBrands() {
  return cachePublic('available-curated-brands', [], LISTINGS, () => getAvailableCuratedBrands(publicSupabase()))
}

export function getCachedListingCoversByIds(listingIds: string[]) {
  return cachePublic('listing-covers', [listingIds], LISTINGS, () => getListingCoversByIds(publicSupabase(), listingIds))
}

export function getCachedListingMedia(listingId: string) {
  return cachePublic('listing-media', [listingId], LISTINGS, () => getListingMedia(publicSupabase(), listingId))
}

export function getCachedLivePageListings() {
  return cachePublic('live-page-listings', [], LISTINGS_AND_SUPPLIERS, () => getLivePageListings(publicSupabase()))
}

export function getCachedMoreFromSupplier(input: { supplierId: string; excludeListingId: string; limit: number }) {
  return cachePublic('more-from-supplier', [input], LISTINGS_AND_SUPPLIERS, () =>
    getMoreFromSupplier(publicSupabase(), input)
  )
}

export function getCachedPublishedListingWithSupplier(id: string) {
  return cachePublic('published-listing-with-supplier', [id], LISTINGS_AND_SUPPLIERS, () =>
    getPublishedListingWithSupplier(publicSupabase(), id)
  )
}

export function getCachedSearchPageData(input: ListingSearchInput) {
  return cachePublic('search-page-data', [input], LISTINGS_AND_SUPPLIERS, () =>
    getSearchPageData(publicSupabase(), input)
  )
}

export function getCachedSearchListings(input: ListingSearchInput) {
  return cachePublic('search-listings', [input], LISTINGS_AND_SUPPLIERS, () => searchListings(publicSupabase(), input))
}

export function getCachedSimilarListings(listingId: string, bounds: { limit: number; offset?: number }) {
  return cachePublic('similar-listings', [listingId, bounds], LISTINGS_AND_SUPPLIERS, () =>
    getSimilarListings(publicSupabase(), listingId, bounds)
  )
}

export function getCachedSimilarPageData(params: SimilarModeParams) {
  return cachePublic('similar-page-data', [params], LISTINGS_AND_SUPPLIERS, () =>
    getSimilarPageData(publicSupabase(), params)
  )
}

// The original returns a Map, which the cache can't store: entries are
// cached and the Map rebuilt.
export async function getCachedSupplierListingPreviews(supplierIds: string[]): Promise<SupplierListingPreviewsResult> {
  const cached = await cachePublic('supplier-listing-previews', [supplierIds], LISTINGS, async () => {
    const result = await getSupplierListingPreviews(publicSupabase(), supplierIds)
    return result.ok ? { ok: true as const, entries: [...result.bySupplierId.entries()] } : { ok: false as const }
  })
  return cached.ok
    ? { ok: true, bySupplierId: new Map<string, ListingCardData[]>(cached.entries) }
    : { ok: false }
}
