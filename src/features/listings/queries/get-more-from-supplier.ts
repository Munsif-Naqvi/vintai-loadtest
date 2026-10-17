import type { SupabaseClient } from '@supabase/supabase-js'
import { searchListings } from './search-listings'
import type { ListingSearchItem } from '../types'

export type MoreFromSupplierResult = { ok: true; listings: ListingSearchItem[] } | { ok: false }

// Up to `limit` other public listings from the same supplier, for the
// listing page. One bounded search_listings() call with ?supplier=, the
// same query (eligibility, order) as its View All page
// /listings?supplier=<id>; one extra row is fetched so excluding the
// current listing still leaves `limit`.
export async function getMoreFromSupplier(
  supabase: SupabaseClient,
  { supplierId, excludeListingId, limit }: { supplierId: string; excludeListingId: string; limit: number }
): Promise<MoreFromSupplierResult> {
  const result = await searchListings(supabase, {
    query: null,
    category: null,
    supplierId,
    brand: null,
    grade: null,
    minPrice: null,
    maxPrice: null,
    inStockOnly: false,
    sort: 'relevance',
    limit: limit + 1,
    offset: 0,
    scope: 'direct',
  })
  if (!result.ok) return { ok: false }

  return {
    ok: true,
    listings: result.data.items.filter((item) => item.id !== excludeListingId).slice(0, limit),
  }
}
