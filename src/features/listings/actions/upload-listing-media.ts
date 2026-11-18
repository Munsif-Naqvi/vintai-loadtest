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
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

const STORAGE_BUCKET = 'listing-media'
const MAX_IMAGES_PER_LISTING = 3

// Bound with listingId via .bind(null, listingId) at the call site.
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

  // Ownership check; never trusts listingId alone.
  const listing = await getListingForEdit(supabase, listingId, user.id)

  if (!listing) {
    return {
      success: false,
      error: 'This listing does not exist, or you do not have permission to manage it.',
    }
  }

  const { file } = parsed.data

  // The cap is enforced here, before any upload.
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

  // <listing_id>/<uuid>.<ext>: the bucket's RLS checks the listing_id
  // segment against the owner. Never a client-supplied path.
  const extension = MIME_TYPE_EXTENSIONS[file.type] ?? 'bin'
  const storagePath = `${listingId}/${randomUUID()}.${extension}`

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, file, { contentType: file.type })

  if (uploadError) {
    return { success: false, error: 'The image could not be uploaded.' }
  }

  // The first image becomes the cover automatically.
  const { error: insertError } = await supabase.from('listing_media').insert({
    listing_id: listingId,
    storage_path: storagePath,
    is_cover: (count ?? 0) === 0,
  })

  if (insertError) {
    // Remove the orphaned Storage object.
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath])

    return { success: false, error: 'The image could not be saved.' }
  }

  revalidatePath(`/supplier/listings/${listingId}/edit`)

  // Public listing data changed: refresh the cached browsing pages.
  refreshPublicData(PUBLIC_TAGS.listings)
  return { success: true }
}