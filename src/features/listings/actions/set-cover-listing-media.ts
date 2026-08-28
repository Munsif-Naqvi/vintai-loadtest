'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getListingForEdit } from '../queries/get-listing-for-edit'
import type { CreateListingResult } from '../types'

// Bound with the target listingId and mediaId via .bind(null, listingId,
// mediaId) at the call site.
export async function setCoverListingMedia(
  listingId: string,
  mediaId: string,
  _previousState: CreateListingResult | null,
  _formData: FormData
): Promise<CreateListingResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to update the cover image.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can manage listing media.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before updating media.',
    }
  }

  const listing = await getListingForEdit(supabase, listingId, user.id)

  if (!listing) {
    return {
      success: false,
      error: 'This listing does not exist, or you do not have permission to manage it.',
    }
  }

  // The database enforces "at most one cover per listing" via a partial
  // unique index — it is not reimplemented here. But that constraint
  // means two rows can never both hold is_cover = true at once, so the
  // existing cover must be cleared first; otherwise setting a new cover
  // while the old one is still true would itself violate that same
  // constraint. This is sequencing around the constraint, not replacing
  // it — the database still has the final say (see error handling below).
  const { error: clearError } = await supabase
    .from('listing_media')
    .update({ is_cover: false })
    .eq('listing_id', listingId)
    .eq('is_cover', true)

  if (clearError) {
    return { success: false, error: 'The cover image could not be updated.' }
  }

  const { data, error: setError } = await supabase
    .from('listing_media')
    .update({ is_cover: true })
    .eq('id', mediaId)
    .eq('listing_id', listingId)
    .select('id')

  if (setError) {
    // Covers a conflicting-cover rejection from the database's own
    // constraint (e.g. a concurrent request), surfaced generically.
    return { success: false, error: 'The cover image could not be updated.' }
  }

  if (!data || data.length === 0) {
    return {
      success: false,
      error: 'This image does not exist, or does not belong to this listing.',
    }
  }

  revalidatePath(`/supplier/listings/${listingId}/media`)
  // Refinement 4 (2026-08-28): also revalidated here now that the same
  // "Set as cover" control renders inline on the Edit Listing page (see
  // ListingMediaManager), and because the cover is now also surfaced on
  // the supplier's own listings list and on order displays elsewhere in
  // the app — those pages re-fetch on their own next load regardless,
  // this just keeps the Edit page itself in sync immediately.
  revalidatePath(`/supplier/listings/${listingId}/edit`)

  return { success: true }
}