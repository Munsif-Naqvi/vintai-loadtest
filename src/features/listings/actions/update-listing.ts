'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createListingSchema } from '../validation/create-listing'
import type { CreateListingResult } from '../types'

// Editable fields are identical to creation, so createListingSchema is
// reused as-is rather than duplicated. status/id/supplier_id/created_at
// are never part of this schema and are never read from client input.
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

  // Ownership is enforced directly in the query — both id and supplier_id
  // must match, so this can never update a listing belonging to another
  // supplier even if a malicious client sends an arbitrary listingId.
  // status/created_at/id/supplier_id are never included in the update
  // payload, so editing can never change them.
  const { data, error } = await supabase
    .from('listings')
    .update(parsed.data)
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