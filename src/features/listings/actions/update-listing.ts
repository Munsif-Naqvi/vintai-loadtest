'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createListingSchema } from '../validation/create-listing'
import type { CreateListingResult } from '../types'

// Reuses createListingSchema. id, supplier_id and status never come from
// the client; status is computed server-side below. Bound with listingId
// via .bind(null, listingId) at the call site.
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

  // Current status decides the auto-sync below; also the ownership check.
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

  // Auto-sync status with quantity (never touches Draft/Archived):
  //  - restocking an OutOfStock listing republishes it;
  //  - zeroing a Published listing marks it OutOfStock.
  if (currentListing.status === 'OutOfStock' && parsed.data.available_quantity > 0) {
    updatePayload.status = 'Published'
  } else if (currentListing.status === 'Published' && parsed.data.available_quantity === 0) {
    updatePayload.status = 'OutOfStock'
  }

  // id + supplier_id in the query enforce ownership. status is only ever
  // one of the server-computed values above.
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