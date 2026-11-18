'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getListingForEdit } from '../queries/get-listing-for-edit'
import type { CreateListingResult } from '../types'
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// Bound with listingId and mediaId via .bind() at the call site.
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

  // A partial unique index allows one cover per listing, so clear the
  // current cover first; the database still has the final say.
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
    // E.g. a concurrent request hit the one-cover constraint.
    return { success: false, error: 'The cover image could not be updated.' }
  }

  if (!data || data.length === 0) {
    return {
      success: false,
      error: 'This image does not exist, or does not belong to this listing.',
    }
  }

  revalidatePath(`/supplier/listings/${listingId}/edit`)

  // Public listing data changed: refresh the cached browsing pages.
  refreshPublicData(PUBLIC_TAGS.listings)
  return { success: true }
}