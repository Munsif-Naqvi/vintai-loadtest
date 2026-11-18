'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { submitOrderReviewsSchema } from '../validation/submit-order-reviews'
import type { ReviewField, SubmitOrderReviewsOutcome, SubmitOrderReviewsResult } from '../types'
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// submit_order_reviews() (SECURITY DEFINER) is the real check: the caller
// must be the order's buyer, a reseller, not the listing's supplier, and
// the order must be Completed right now. Both reviews are stored together
// or not at all, once per order. The checks here are fast fails. Bound
// with orderId via .bind() at the call site.
export async function submitOrderReviews(
  orderId: string,
  _previousState: SubmitOrderReviewsResult | null,
  formData: FormData
): Promise<SubmitOrderReviewsResult> {
  const parsed = submitOrderReviewsSchema.safeParse({
    listing_rating: formData.get('listing_rating'),
    listing_text: formData.get('listing_text'),
    supplier_rating: formData.get('supplier_rating'),
    supplier_text: formData.get('supplier_text'),
  })

  if (!parsed.success) {
    const fieldErrors: Partial<Record<ReviewField, string>> = {}
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as ReviewField
      fieldErrors[field] ??= issue.message
    }
    return { success: false, error: 'Please check your review.', fieldErrors }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to leave a review.' }
  }

  const profile = await getProfileById(supabase, user.id)
  if (!profile || profile.role !== 'reseller') {
    return { success: false, error: 'Only the reseller who bought this order can review it.' }
  }

  const { listing_rating, listing_text, supplier_rating, supplier_text } = parsed.data
  const { data, error } = await supabase.rpc('submit_order_reviews', {
    p_order_id: orderId,
    p_listing_rating: listing_rating,
    p_listing_body: listing_text,
    p_supplier_rating: supplier_rating,
    p_supplier_body: supplier_text,
  })

  if (error) {
    console.error('submitOrderReviews: submit_order_reviews failed:', error.code, error.message)
    return { success: false, error: 'Your review could not be saved. Please try again.' }
  }

  const outcome = (Array.isArray(data) ? data[0]?.outcome : undefined) as SubmitOrderReviewsOutcome | undefined

  switch (outcome) {
    case 'submitted':
    case 'already_reviewed':
      // A retry after a lost response lands here too: the review is saved.
      revalidatePath(`/reseller/orders/${orderId}`)
      // New ratings and reviews show on the cached browsing pages at once.
      refreshPublicData(PUBLIC_TAGS.reviews)
      return { success: true, outcome }
    case 'not_completed':
      return { success: false, error: 'Only completed orders can be reviewed.' }
    case 'not_eligible':
      return { success: false, error: 'This purchase can’t be reviewed from this account.' }
    case 'not_authenticated':
      return { success: false, error: 'You must be signed in to leave a review.' }
    default:
      return { success: false, error: 'This order does not exist, or does not belong to you.' }
  }
}
