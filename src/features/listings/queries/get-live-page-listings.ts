import type { SupabaseClient } from '@supabase/supabase-js'
import { searchListings } from './search-listings'
import { buildSearchHref } from '../validation/search-listings'
import type { ListingSearchItem } from '../types'

// The Live page's "Browse Listings": a short, bounded preview of the
// catalogue that doesn't depend on any live or scheduled session.
export const LIVE_PAGE_LISTINGS_LIMIT = 6
// Its View All: the catalogue in the same order ('relevance' with no
// query: in stock first, then newest), so the preview is its first cards.
export const LIVE_PAGE_LISTINGS_HREF = buildSearchHref({})

export type LivePageListingsResult = { ok: true; listings: ListingSearchItem[] } | { ok: false }

// One search_listings() browse call: public eligibility (Published /
// OutOfStock only, RLS applies) and ordering shared with /listings.
export async function getLivePageListings(supabase: SupabaseClient): Promise<LivePageListingsResult> {
  const result = await searchListings(supabase, {
    query: null,
    category: null,
    supplierId: null,
    brand: null,
    grade: null,
    minPrice: null,
    maxPrice: null,
    inStockOnly: false,
    sort: 'relevance',
    limit: LIVE_PAGE_LISTINGS_LIMIT,
    offset: 0,
    scope: 'direct',
  })
  return result.ok ? { ok: true, listings: result.data.items } : { ok: false }
}
