'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { CreateListingResult } from '../types'
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// Bound with listingId via .bind(null, listingId) at the call site.
// Restoring sets status to Draft only; it does not publish.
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

  // Ownership and status = Archived are enforced in the WHERE clause.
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
    // Missing, not owned, or not Archived: one message, no leaking which.
    return {
      success: false,
      error:
        'This listing could not be restored. It may not exist, may not belong to you, or may not currently be archived.',
    }
  }

  revalidatePath('/supplier/listings')

  // Public listing data changed: refresh the cached browsing pages.
  refreshPublicData(PUBLIC_TAGS.listings)
  return { success: true }
}