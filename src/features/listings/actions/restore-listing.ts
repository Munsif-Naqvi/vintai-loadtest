'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { CreateListingResult } from '../types'

// Bound with the target listingId via .bind(null, listingId) at the call
// site (see RestoreListingButton), same pattern as archiveListing/
// publishListing.
//
// This is a lifecycle transition, not an edit: the update payload is
// { status: 'Draft' } only — no other column is ever written here.
// Critically, restoring does NOT publish: the resulting status is Draft,
// not Published. Making a restored listing live again requires the
// separate, existing Publish action.
export async function restoreListing(
  listingId: string,
  _previousState: CreateListingResult | null,
  _formData: FormData
): Promise<CreateListingResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to restore a listing.' }
  }

  // Reuses the existing profile query (getProfileById) rather than a new
  // profile-fetching abstraction — same helper getCurrentUserProfile()
  // itself delegates to.
  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can restore listings.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before restoring.',
    }
  }

  // The transition condition (status = Archived) is enforced directly in
  // the mutation's WHERE clause alongside ownership, not checked
  // beforehand and trusted. Only status is written, and only to Draft.
  const { data, error } = await supabase
    .from('listings')
    .update({ status: 'Draft' })
    .eq('id', listingId)
    .eq('supplier_id', user.id)
    .eq('status', 'Archived')
    .select('id')

  if (error) {
    return { success: false, error: 'This listing could not be restored.' }
  }

  if (!data || data.length === 0) {
    // Covers: listing doesn't exist, belongs to another supplier, or
    // isn't currently Archived — all collapse to one message rather than
    // leaking which case it was.
    return {
      success: false,
      error:
        'This listing could not be restored. It may not exist, may not belong to you, or may not currently be archived.',
    }
  }

  // Restoring happens inline on the listing surface (no redirect), so the
  // page is revalidated to reflect the new status immediately.
  revalidatePath('/supplier/listings')

  return { success: true }
}