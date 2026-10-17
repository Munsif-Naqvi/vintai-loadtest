import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { publicListingItemSchema } from './public-listing-item-schema'
import { listingSearchInputSchema, type ListingSearchInput } from '../validation/search-listings'
import { brandMatchNames, getCuratedBrand } from '../data/curated-brands'
import type { ListingSearchResult } from '../types'

// Shared by autocomplete and the full results page. Matching, ranking and
// public eligibility all live in public.search_listings() (SECURITY
// INVOKER, so RLS still applies); this module only validates, maps the
// arguments, and checks the response before handing it on.

// Exact argument names of public.search_listings(). A brand filter is
// sent as the brand's names (canonical + aliases); the database matches
// them exactly against the normalized stored brand.
export function buildSearchListingsArgs(input: ListingSearchInput) {
  const brand = getCuratedBrand(input.brand)
  return {
    p_query: input.query,
    p_category: input.category,
    p_grade: input.grade,
    p_min_price: input.minPrice,
    p_max_price: input.maxPrice,
    p_in_stock_only: input.inStockOnly,
    p_sort: input.sort,
    p_limit: input.limit,
    p_offset: input.offset,
    p_scope: input.scope,
    p_supplier_id: input.supplierId,
    p_brands: brand ? brandMatchNames(brand) : null,
  }
}

// The function's documented response.
const searchItemSchema = publicListingItemSchema.extend({
  match_tier: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  relevance: z.number(),
})

const interpretationSchema = z
  .object({
    brand: z.string().nullable(),
    brand_ambiguous: z.boolean(),
    terms: z.string().nullable(),
    relaxed_terms: z.string().nullable(),
    unmatched_terms: z.array(z.string()),
  })
  .transform((value) => ({
    brand: value.brand,
    brandAmbiguous: value.brand_ambiguous,
    terms: value.terms,
    relaxedTerms: value.relaxed_terms,
    unmatchedTerms: value.unmatched_terms,
  }))

const searchPageSchema = z.object({
  items: z.array(searchItemSchema),
  total: z.number().int().min(0),
  limit: z.number().int(),
  offset: z.number().int(),
  scope: z.enum(['direct', 'alternatives']),
  interpretation: interpretationSchema.nullable(),
})

export async function searchListings(
  supabase: SupabaseClient,
  input: ListingSearchInput
): Promise<ListingSearchResult> {
  const parsedInput = listingSearchInputSchema.safeParse(input)
  if (!parsedInput.success) {
    return { ok: false, error: 'invalid_input' }
  }

  const { data, error } = await supabase.rpc('search_listings', buildSearchListingsArgs(parsedInput.data))

  if (error) {
    // Logged server-side only; callers get a generic error, never the
    // database message.
    console.error('searchListings: search_listings RPC failed:', error.code, error.message)
    return { ok: false, error: 'unavailable' }
  }

  const parsedPage = searchPageSchema.safeParse(data)
  if (!parsedPage.success) {
    console.error('searchListings: unexpected search_listings response shape')
    return { ok: false, error: 'unavailable' }
  }

  return { ok: true, data: parsedPage.data }
}
