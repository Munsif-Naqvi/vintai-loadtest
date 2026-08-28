'use server'

import { createClient } from '@/lib/supabase/server'
import { createListingSchema } from '../validation/create-listing'
import type { CreateListingResult } from '../types'

// Mirrors the auth feature's Server Action structure (see
// src/features/auth/actions/sign-up.ts): parse FormData, validate,
// resolve identity, perform the one Supabase operation this action owns,
// return a structured result. Route-level authorization (authenticated +
// verified supplier) is already enforced by the Proxy before this action
// can be reached from the supplier UI; the identity check below is
// defense-in-depth for the action itself, not a duplicate of that policy.
export async function createListing(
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
    return { success: false, error: 'You must be signed in to create a listing.' }
  }

  // supplier_id comes from the authenticated identity, and status is
  // fixed to Draft here — neither is ever read from client input.
  //
  // .select('id').single() added (Refinement 4, 2026-08-28): the insert
  // itself is unchanged, this only reads back the id Postgres already
  // generated, so the form can continue straight into the new listing's
  // Edit page (where photos are now managed inline) instead of leaving
  // the supplier to find it again from the listings list.
  const { data, error } = await supabase
    .from('listings')
    .insert({
      ...parsed.data,
      supplier_id: user.id,
      status: 'Draft',
    })
    .select('id')
    .single()

  if (error) {
    return { success: false, error: error.message }
  }

  return { success: true, listingId: data.id }
}