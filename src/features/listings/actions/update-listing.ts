'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createListingSchema } from '../validation/create-listing'
import type { CreateListingResult } from '../types'

// Editable fields are identical to creation, so createListingSchema is
// reused as-is rather than duplicated. id/supplier_id/created_at are
// never part of this schema and are never read from client input.
// status is likewise never taken from client input — it's computed
// server-side (see the auto-sync logic below, added 2026-08-19) based on
// the listing's current status and the new available_quantity, not
// anything the client sends directly.
//
// Bound with the target listingId via .bind(null, listingId) at the call
// site (see EditListingForm), which is why listingId is the first
// parameter ahead of the (previousState, formData) shape useActionState
// requires.
export async function updateListing(
  listingId: string,
  _previousState: CreateListingResult | null,
  formData: FormData
): Promise<CreateListingResult> {
  const parsed = createListingSchema.safeParse({
    title: formData.get('title'),
    description: formData.get('description'),
    brand: formData.get('brand'),
    category: formData.get('category'),
    pieces_per_bale: formData.get('pieces_per_bale'),
    price: formData.get('price'),
    available_quantity: formData.get('available_quantity'),
    declared_grade: formData.get('declared_grade'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid listing details.',
    }
  }

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to edit a listing.' }
  }

  // Read current status first — needed to decide whether this edit
  // should also flip status (see below). Also doubles as the
  // existence/ownership check the update itself already performed
  // before this change; kept as a single combined check rather than two
  // separate ones.
  const { data: currentListing, error: currentListingError } = await supabase
    .from('listings')
    .select('status')
    .eq('id', listingId)
    .eq('supplier_id', user.id)
    .single()

  if (currentListingError || !currentListing) {
    return {
      success: false,
      error: 'Listing not found, or you do not have permission to edit it.',
    }
  }

  const updatePayload: Record<string, unknown> = { ...parsed.data }

  // Auto-sync status with the new quantity (product decision,
  // 2026-08-19). Two symmetric cases, both scoped to only the specific
  // status transition they own — neither ever touches Draft/Archived:
  //  - Restocking (quantity now > 0) republishes an OutOfStock listing
  //    automatically, without a separate manual "republish" step.
  //  - Manually zeroing out a Published listing's quantity marks it
  //    OutOfStock, the same way the payment flow already does when
  //    quantity is depleted by a purchase — an edit shouldn't be able to
  //    leave a listing showing 0 stock while still marked Published.
  if (currentListing.status === 'OutOfStock' && parsed.data.available_quantity > 0) {
    updatePayload.status = 'Published'
  } else if (currentListing.status === 'Published' && parsed.data.available_quantity === 0) {
    updatePayload.status = 'OutOfStock'
  }

  // Ownership is enforced directly in the query — both id and supplier_id
  // must match, so this can never update a listing belonging to another
  // supplier even if a malicious client sends an arbitrary listingId.
  // created_at/id/supplier_id are never included in the update payload,
  // so editing can never change them — status is now conditionally
  // included, but only ever to one of the two values computed above,
  // never from client input directly.
  const { data, error } = await supabase
    .from('listings')
    .update(updatePayload)
    .eq('id', listingId)
    .eq('supplier_id', user.id)
    .select('id')

  if (error) {
    return { success: false, error: error.message }
  }

  if (!data || data.length === 0) {
    return {
      success: false,
      error: 'Listing not found, or you do not have permission to edit it.',
    }
  }

  redirect('/supplier/listings')
}