import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { publicListingItemSchema } from './public-listing-item-schema'
import { isUuid } from '../validation/search-listings'
import { SIMILAR_LIMIT_MAX, SIMILAR_OFFSET_MAX } from '../validation/similar-listings'
import type { SimilarListingsResult } from '../types'

// Listings similar to one public listing: the listing page's "Similar
// items" and /listings?similar_to=<id>. Matching, ranking, supplier
// diversity and public eligibility (Published/OutOfStock only) all live in
// public.similar_listings() (SECURITY INVOKER, so RLS still applies); this
// module validates, calls it once, and checks the response.

const similarItemSchema = publicListingItemSchema.extend({ similarity: z.number() })

const similarPageSchema = z.object({
  reference: z.object({ id: z.string(), title: z.string() }).nullable(),
  items: z.array(similarItemSchema),
  total: z.number().int().min(0),
  limit: z.number().int(),
  offset: z.number().int(),
})

const boundsSchema = z.object({
  limit: z.number().int().min(1).max(SIMILAR_LIMIT_MAX),
  offset: z.number().int().min(0).max(SIMILAR_OFFSET_MAX),
})

export async function getSimilarListings(
  supabase: SupabaseClient,
  listingId: string,
  bounds: { limit: number; offset?: number }
): Promise<SimilarListingsResult> {
  const parsedBounds = boundsSchema.safeParse({ offset: 0, ...bounds })
  if (!parsedBounds.success) {
    return { ok: false, error: 'invalid_input' }
  }
  const { limit, offset } = parsedBounds.data

  // A malformed id can't be a listing: the same answer the database gives
  // for a missing one, without calling it.
  if (!isUuid(listingId)) {
    return { ok: true, data: { reference: null, items: [], total: 0, limit, offset } }
  }

  const { data, error } = await supabase.rpc('similar_listings', {
    p_listing_id: listingId,
    p_limit: limit,
    p_offset: offset,
  })

  if (error) {
    // Logged server-side only; callers get a generic error.
    console.error('getSimilarListings: similar_listings RPC failed:', error.code, error.message)
    return { ok: false, error: 'unavailable' }
  }

  const parsedPage = similarPageSchema.safeParse(data)
  if (!parsedPage.success) {
    console.error('getSimilarListings: unexpected similar_listings response shape')
    return { ok: false, error: 'unavailable' }
  }

  // Defence in depth: the reference is never one of its own results.
  const page = parsedPage.data
  return { ok: true, data: { ...page, items: page.items.filter((item) => item.id !== listingId.toLowerCase()) } }
}
