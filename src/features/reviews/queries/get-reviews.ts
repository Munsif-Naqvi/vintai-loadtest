import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { REVIEW_DISPLAY_LIMIT } from '../validation/submit-order-reviews'
import type { OwnOrderReviewsResult, ReviewSummaryResult } from '../types'

const starRating = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])

// The functions' documented response; unknown keys are stripped.
const summarySchema = z
  .object({
    rating_count: z.number().int().min(0),
    rating_average: z.union([z.number(), z.string()]).nullable(),
    written_count: z.number().int().min(0),
    items: z.array(
      z.object({
        id: z.string(),
        rating: starRating,
        body: z.string(),
        created_at: z.string(),
        reviewer_initial: z.string(),
        verified_purchase: z.boolean(),
      })
    ),
  })
  .nullable()

async function readReviews(
  supabase: SupabaseClient,
  fn: 'get_listing_reviews' | 'get_supplier_reviews',
  args: Record<string, unknown>
): Promise<ReviewSummaryResult> {
  const { data, error } = await supabase.rpc(fn, { ...args, p_limit: REVIEW_DISPLAY_LIMIT, p_offset: 0 })
  if (error) {
    console.error(`${fn} failed:`, error.code, error.message)
    return { ok: false }
  }
  const parsed = summarySchema.safeParse(data)
  if (!parsed.success) {
    console.error(`${fn}: unexpected response shape`)
    return { ok: false }
  }
  if (parsed.data === null) {
    return { ok: true, summary: null }
  }
  const { rating_count, rating_average, written_count, items } = parsed.data
  // numeric arrives as a JSON number; parsed defensively either way.
  const average = rating_average === null ? null : Number(rating_average)
  return {
    ok: true,
    summary: {
      ratingCount: rating_count,
      ratingAverage: rating_count > 0 && average !== null && Number.isFinite(average) ? average : null,
      writtenCount: written_count,
      reviews: items,
    },
  }
}

// Listing reviews for /listings/[id]: listing ratings only.
export function getListingReviews(supabase: SupabaseClient, listingId: string): Promise<ReviewSummaryResult> {
  return readReviews(supabase, 'get_listing_reviews', { p_listing_id: listingId })
}

// Supplier reviews for /suppliers/[id]: direct supplier ratings only,
// never the supplier's listing ratings.
export function getSupplierReviews(supabase: SupabaseClient, supplierId: string): Promise<ReviewSummaryResult> {
  return readReviews(supabase, 'get_supplier_reviews', { p_supplier_id: supplierId })
}

const ownReviewSchema = z.object({ rating: starRating, body: z.string().nullable() }).nullable()

// The signed-in buyer's own reviews of one order (RLS: buyer_id =
// auth.uid(), so another buyer's order reads as "not reviewed", and the
// submit RPC refuses it anyway).
export async function getOwnOrderReviews(supabase: SupabaseClient, orderId: string): Promise<OwnOrderReviewsResult> {
  const [listing, supplier] = await Promise.all([
    supabase.from('listing_reviews').select('rating, body').eq('order_id', orderId).maybeSingle(),
    supabase.from('supplier_reviews').select('rating, body').eq('order_id', orderId).maybeSingle(),
  ])
  if (listing.error || supplier.error) {
    return { ok: false }
  }
  const parsedListing = ownReviewSchema.safeParse(listing.data)
  const parsedSupplier = ownReviewSchema.safeParse(supplier.data)
  if (!parsedListing.success || !parsedSupplier.success) {
    return { ok: false }
  }
  return { ok: true, listing: parsedListing.data, supplier: parsedSupplier.data }
}
