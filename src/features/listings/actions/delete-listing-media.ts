'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getListingForEdit } from '../queries/get-listing-for-edit'
import type { CreateListingResult } from '../types'

const STORAGE_BUCKET = 'listing-media'

// Bound with the target listingId and mediaId via .bind(null, listingId,
// mediaId) at the call site.
export async function deleteListingMedia(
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
    return { success: false, error: 'You must be signed in to delete an image.' }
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
      error: 'Your supplier account must be verified before deleting media.',
    }
  }

  const listing = await getListingForEdit(supabase, listingId, user.id)

  if (!listing) {
    return {
      success: false,
      error: 'This listing does not exist, or you do not have permission to manage it.',
    }
  }

  const { data: media, error: fetchError } = await supabase
    .from('listing_media')
    .select('id, storage_path')
    .eq('id', mediaId)
    .eq('listing_id', listingId)
    .single()

  if (fetchError || !media) {
    return {
      success: false,
      error: 'This image does not exist, or does not belong to this listing.',
    }
  }

  // Storage object first, then the row — if Storage removal fails, the
  // row is left intact rather than deleting a reference to a file that
  // may still exist, so the deletion can be safely retried.
  const { error: storageError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .remove([media.storage_path])

  if (storageError) {
    return { success: false, error: 'The image could not be deleted.' }
  }

  const { error: deleteError } = await supabase
    .from('listing_media')
    .delete()
    .eq('id', mediaId)
    .eq('listing_id', listingId)

  if (deleteError) {
    return { success: false, error: 'The image could not be deleted.' }
  }

  // If the deleted image was the cover, no new cover is selected here —
  // the listing may temporarily have no cover image, by design.
  //
  // Refinement 5 (2026-08-28): the standalone /media route this used to
  // also revalidate has been removed entirely — the Edit Listing page is
  // now the only place this control renders (see ListingMediaManager).
  revalidatePath(`/supplier/listings/${listingId}/edit`)

  return { success: true }
}