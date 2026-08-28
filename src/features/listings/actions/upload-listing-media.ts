'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getListingForEdit } from '../queries/get-listing-for-edit'
import {
  uploadListingMediaSchema,
  MIME_TYPE_EXTENSIONS,
} from '../validation/listing-media'
import type { CreateListingResult } from '../types'

const STORAGE_BUCKET = 'listing-media'
const MAX_IMAGES_PER_LISTING = 3

// Bound with the target listingId via .bind(null, listingId) at the call
// site, same pattern as the listing lifecycle actions.
export async function uploadListingMedia(
  listingId: string,
  _previousState: CreateListingResult | null,
  formData: FormData
): Promise<CreateListingResult> {
  const parsed = uploadListingMediaSchema.safeParse({
    file: formData.get('file'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid image.',
    }
  }

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to upload an image.' }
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
      error: 'Your supplier account must be verified before uploading media.',
    }
  }

  // Ownership check: reuses the same query the editing slice uses to
  // confirm a listing belongs to this supplier, rather than a second
  // ownership mechanism. Never trusts listingId on its own.
  const listing = await getListingForEdit(supabase, listingId, user.id)

  if (!listing) {
    return {
      success: false,
      error: 'This listing does not exist, or you do not have permission to manage it.',
    }
  }

  const { file } = parsed.data

  // Enforced here, in the Server Action — not merely by disabling the UI
  // control. Counted, and rejected, before any Storage upload happens.
  const { count, error: countError } = await supabase
    .from('listing_media')
    .select('id', { count: 'exact', head: true })
    .eq('listing_id', listingId)

  if (countError) {
    return { success: false, error: 'The image could not be uploaded.' }
  }

  if ((count ?? 0) >= MAX_IMAGES_PER_LISTING) {
    return { success: false, error: 'A listing can have a maximum of 3 images.' }
  }

  // Deterministic, ownership-aware path matching the existing Storage
  // policy convention: <listing_id>/<uuid>.<extension>. The listing_id
  // segment is what the bucket's RLS policies check against
  // public.listings.supplier_id — never a client-supplied path.
  const extension = MIME_TYPE_EXTENSIONS[file.type] ?? 'bin'
  const storagePath = `${listingId}/${randomUUID()}.${extension}`

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, file, { contentType: file.type })

  if (uploadError) {
    return { success: false, error: 'The image could not be uploaded.' }
  }

  // Refinement 6 (2026-08-28): the first image ever uploaded for a
  // listing becomes its cover automatically — count is already known
  // from the cap check above, so this needs no extra query. Every
  // subsequent upload is still is_cover: false, exactly as before; the
  // supplier changes the cover explicitly via setCoverListingMedia
  // (ListingMediaItem's "Set as cover" button) same as always. This
  // doesn't touch the one-cover-per-listing constraint or
  // setCoverListingMedia's own logic at all — it only changes what a
  // listing with zero prior images defaults to, so "which image is the
  // cover" is never ambiguous after adding just one photo.
  const { error: insertError } = await supabase.from('listing_media').insert({
    listing_id: listingId,
    storage_path: storagePath,
    is_cover: (count ?? 0) === 0,
  })

  if (insertError) {
    // Clean up the orphaned Storage object rather than leaving it behind
    // with no database record pointing to it.
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath])

    return { success: false, error: 'The image could not be saved.' }
  }

  // Refinement 5 (2026-08-28): the standalone /media route this used to
  // also revalidate has been removed entirely — the Edit Listing page is
  // now the only place this form renders (see ListingMediaManager).
  revalidatePath(`/supplier/listings/${listingId}/edit`)

  return { success: true }
}