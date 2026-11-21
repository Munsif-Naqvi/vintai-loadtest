// Verified-purchase reviews. Listing and supplier ratings are separate;
// neither feeds the other's average.

export type StarRating = 1 | 2 | 3 | 4 | 5

// One public written review, as get_listing_reviews / get_supplier_reviews
// return it: no buyer name or id, no order details.
export interface PublicReview {
  id: string
  rating: StarRating
  body: string
  created_at: string
  // First letter of the reviewer's display name ('' when they have none).
  reviewer_initial: string
  // Always backed by the review's order being Completed at read time.
  verified_purchase: boolean
}

// ratingAverage: unrounded mean of all star ratings; null (never 0) with none.
export interface ReviewSummary {
  ratingCount: number
  ratingAverage: number | null
  writtenCount: number
  // The newest written reviews (REVIEW_DISPLAY_LIMIT at most).
  reviews: PublicReview[]
}

// A failed read is `ok: false`, never "no reviews". `summary: null` means
// the listing/supplier isn't public.
export type ReviewSummaryResult = { ok: true; summary: ReviewSummary | null } | { ok: false }

// The calling buyer's own submitted reviews for one order.
export interface SubmittedReview {
  rating: StarRating
  body: string | null
}
export type OwnOrderReviewsResult =
  | { ok: true; listing: SubmittedReview | null; supplier: SubmittedReview | null }
  | { ok: false }

// Outcomes of submit_order_reviews().
export type SubmitOrderReviewsOutcome =
  | 'submitted'
  | 'already_reviewed'
  | 'not_completed'
  | 'not_eligible'
  | 'not_found'
  | 'not_authenticated'

export type ReviewField = 'listing_rating' | 'listing_text' | 'supplier_rating' | 'supplier_text'

export type SubmitOrderReviewsResult =
  | { success: true; outcome: 'submitted' | 'already_reviewed' }
  | { success: false; error: string; fieldErrors?: Partial<Record<ReviewField, string>> }

// Same count and unrounded average as the listing page's reviews.
export interface ListingRating {
  average: number
  count: number
}

// Same as the supplier profile's review section (supplier ratings only).
export type SupplierRating = ListingRating
