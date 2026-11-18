'use server'

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { createListingSchema } from '../validation/create-listing'
import { resolveBrandInput } from '../validation/listing-brand'
import type { CreateListingResult } from '../types'
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// The proxy already restricts this to verified suppliers; the identity
// check below is defense in depth.
export async function createListing(
  _previousState: CreateListingResult | null,
  formData: FormData
): Promise<CreateListingResult> {
  // The brand selector (or, without it, the plain brand field).
  const brand = resolveBrandInput(
    { choice: formData.get('brand_choice'), other: formData.get('brand_other'), brand: formData.get('brand') },
    { allowKeep: false }
  )
  if (!brand.ok || !('brand' in brand)) {
    return { success: false, error: brand.ok ? 'Please choose a brand.' : brand.error }
  }

  const parsed = createListingSchema.safeParse({
    title: formData.get('title'),
    description: formData.get('description'),
    brand: brand.brand,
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

  // Allowlist: anything but 'Published' is 'Draft'. Lets New Listing
  // create with its final status in one step.
  const requestedStatus = formData.get('status') === 'Published' ? 'Published' : 'Draft'

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to create a listing.' }
  }

  // Same rule publishListing enforces.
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

  // supplier_id comes from the authenticated identity. The id is read
  // back so New Listing can show image management straight away.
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

  // Public listing data changed: refresh the cached browsing pages.
  refreshPublicData(PUBLIC_TAGS.listings)
  return { success: true, listingId: data.id, status: requestedStatus }
}