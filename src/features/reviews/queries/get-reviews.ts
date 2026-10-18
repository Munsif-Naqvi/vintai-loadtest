import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { REVIEW_DISPLAY_LIMIT } from '../validation/submit-order-reviews'
import type { ListingRating, OwnOrderReviewsResult, ReviewSummaryResult, SupplierRating } from '../types'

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

const RATINGS_BATCH_SIZE = 200
const ratingRowsSchema = z.array(
  z.object({
    id: z.string(),
    rating_count: z.union([z.number(), z.string()]),
    rating_average: z.union([z.number(), z.string()]).nullable(),
  })
)

// Batched rating summaries (one call per 200 ids). Ids without reviews are
// absent. Ratings are a display extra: a failed read logs and returns no
// ratings, so the cards and sections render exactly as before.
async function readRatingSummaries(
  supabase: SupabaseClient,
  fn: 'get_listing_rating_summaries' | 'get_supplier_rating_summaries',
  idsArg: 'p_listing_ids' | 'p_supplier_ids',
  idColumn: 'listing_id' | 'supplier_id',
  inputIds: string[]
): Promise<Map<string, ListingRating>> {
  const ids = [...new Set(inputIds)]
  const ratings = new Map<string, ListingRating>()
  if (ids.length === 0) return ratings

  const batches: string[][] = []
  for (let i = 0; i < ids.length; i += RATINGS_BATCH_SIZE) batches.push(ids.slice(i, i + RATINGS_BATCH_SIZE))

  const results = await Promise.all(batches.map((batch) => supabase.rpc(fn, { [idsArg]: batch })))
  for (const { data, error } of results) {
    if (error) {
      console.error(`${fn} failed:`, error.code, error.message)
      continue
    }
    const parsed = ratingRowsSchema.safeParse(
      Array.isArray(data) ? data.map((row: Record<string, unknown>) => ({ ...row, id: row?.[idColumn] })) : data
    )
    if (!parsed.success) {
      console.error(`${fn}: unexpected response shape`)
      continue
    }
    for (const row of parsed.data) {
      const count = Number(row.rating_count)
      const average = row.rating_average === null ? Number.NaN : Number(row.rating_average)
      if (count > 0 && Number.isFinite(average)) ratings.set(row.id, { average, count })
    }
  }
  return ratings
}

// Card ratings for a page of listings (listing ratings only).
export function getListingRatings(supabase: SupabaseClient, listingIds: string[]): Promise<Map<string, ListingRating>> {
  return readRatingSummaries(supabase, 'get_listing_rating_summaries', 'p_listing_ids', 'listing_id', listingIds)
}

// Directory ratings for a list of suppliers: direct supplier ratings only,
// never their listings' ratings.
export function getSupplierRatings(supabase: SupabaseClient, supplierIds: string[]): Promise<Map<string, SupplierRating>> {
  return readRatingSummaries(supabase, 'get_supplier_rating_summaries', 'p_supplier_ids', 'supplier_id', supplierIds)
}
