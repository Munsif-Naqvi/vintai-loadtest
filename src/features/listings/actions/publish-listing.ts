'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { CreateListingResult } from '../types'

// Bound with the target listingId via .bind(null, listingId) at the call
// site (see PublishListingButton), same pattern as updateListing.
//
// This is a lifecycle transition, not an edit: the update payload is
// { status: 'Published' } only — no other column is ever written here.
export async function publishListing(
  listingId: string,
  _previousState: CreateListingResult | null,
  _formData: FormData
): Promise<CreateListingResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to publish a listing.' }
  }

  // Reuses the existing profile query (getProfileById) rather than a new
  // profile-fetching abstraction — same helper getCurrentUserProfile()
  // itself delegates to.
  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can publish listings.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before publishing.',
    }
  }

  // The transition condition (status = Draft) is enforced directly in the
  // mutation's WHERE clause alongside ownership, not checked separately
  // beforehand and then trusted. Only status is written.
  const { data, error } = await supabase
    .from('listings')
    .update({ status: 'Published' })
    .eq('id', listingId)
    .eq('supplier_id', user.id)
    .eq('status', 'Draft')
    .select('id')

  if (error) {
    return { success: false, error: 'This listing could not be published.' }
  }

  if (!data || data.length === 0) {
    // Covers: listing doesn't exist, belongs to another supplier, or
    // isn't currently Draft — all collapse to one message rather than
    // leaking which case it was.
    return {
      success: false,
      error:
        'This listing could not be published. It may not exist, may not belong to you, or may not currently be a draft.',
    }
  }

  // Publishing happens inline on the listing surface (no redirect), so
  // the page is revalidated to reflect the new status immediately.
  revalidatePath('/supplier/listings')

  return { success: true }
}