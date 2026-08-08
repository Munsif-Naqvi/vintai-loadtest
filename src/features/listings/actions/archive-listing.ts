'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { CreateListingResult } from '../types'

// Bound with the target listingId via .bind(null, listingId) at the call
// site (see ArchiveListingButton), same pattern as updateListing/
// publishListing.
//
// This is a lifecycle transition, not an edit: the update payload is
// { status: 'Archived' } only — no other column is ever written here.
export async function archiveListing(
  listingId: string,
  _previousState: CreateListingResult | null,
  _formData: FormData
): Promise<CreateListingResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to archive a listing.' }
  }

  // Reuses the existing profile query (getProfileById) rather than a new
  // profile-fetching abstraction — same helper getCurrentUserProfile()
  // itself delegates to.
  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can archive listings.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before archiving.',
    }
  }

  // The transition condition (status in Draft/Published) is enforced
  // directly in the mutation's WHERE clause alongside ownership, not
  // checked beforehand and trusted. OutOfStock -> Archived and
  // Archived -> Archived are excluded by this condition, not by a
  // separate check. Only status is written.
  const { data, error } = await supabase
    .from('listings')
    .update({ status: 'Archived' })
    .eq('id', listingId)
    .eq('supplier_id', user.id)
    .in('status', ['Draft', 'Published'])
    .select('id')

  if (error) {
    return { success: false, error: 'This listing could not be archived.' }
  }

  if (!data || data.length === 0) {
    // Covers: listing doesn't exist, belongs to another supplier, is
    // already Archived, or is OutOfStock — all collapse to one message
    // rather than leaking which case it was.
    return {
      success: false,
      error:
        'This listing could not be archived. It may not exist, may not belong to you, or may not currently be a draft or published listing.',
    }
  }

  // Archiving happens inline on the listing surface (no redirect), so the
  // page is revalidated to reflect the new status immediately.
  revalidatePath('/supplier/listings')

  return { success: true }
}