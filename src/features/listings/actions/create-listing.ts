'use server'

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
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

  // Refinement 6 (2026-08-28): a strict two-value allowlist, not a
  // trusted client value — anything other than the literal string
  // 'Published' is treated as 'Draft', same as before this refinement.
  // This is what lets New Listing create the listing with its final
  // status directly (the wireframe's "Save as draft"/"Publish" pair),
  // instead of always creating a Draft and requiring a separate
  // publishListing transition afterward.
  const requestedStatus = formData.get('status') === 'Published' ? 'Published' : 'Draft'

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to create a listing.' }
  }

  // Same authorization publishListing already enforces before its own
  // Draft -> Published transition — reused here, not a new rule, since
  // creating directly as Published is the same privileged action taken
  // one step earlier.
  if (requestedStatus === 'Published') {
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
  }

  // supplier_id comes from the authenticated identity, never from client
  // input.
  //
  // .select('id').single() added (Refinement 4, 2026-08-28): the insert
  // itself is unchanged, this only reads back the id Postgres already
  // generated, so the New Listing page can reveal image management for
  // the new listing without leaving the page (Refinement 6) instead of
  // leaving the supplier to find it again from the listings list.
  const { data, error } = await supabase
    .from('listings')
    .insert({
      ...parsed.data,
      supplier_id: user.id,
      status: requestedStatus,
    })
    .select('id')
    .single()

  if (error) {
    return { success: false, error: error.message }
  }

  return { success: true, listingId: data.id, status: requestedStatus }
}