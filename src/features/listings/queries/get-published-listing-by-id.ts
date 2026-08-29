import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListing } from '../types'

// Same public-read pattern as getPublishedListings(): no dependency on
// the current user, ownership, or verification. id = requested id AND
// status IN (Published, OutOfStock) are enforced directly in the query,
// not fetched-then-filtered. A Draft/Archived listing, or a nonexistent
// id, simply matches no row and returns null; the caller cannot
// distinguish "doesn't exist" from "exists but private" from this
// result, by design.
//
// OutOfStock is included here (unlike getPublishedListings, the browse
// feed, which stays Published-only) so a sold-out listing's own detail
// page still renders — showing the existing "Sold Out" state
// (BuyNowForm already disables itself at available_quantity < 1) —
// instead of 404ing. Added alongside the listing_status auto-sync fix
// (see the accompanying migration): before that fix, a sold-out listing
// incorrectly stayed 'Published' forever, so this distinction didn't
// previously matter in practice.
export async function getPublishedListingById(
  supabase: SupabaseClient,
  id: string
): Promise<PublicListing | null> {
  const { data, error } = await supabase
    .from('listings')
    .select(
      'id, title, description, brand, category, pieces_per_bale, price, available_quantity, declared_grade, status, created_at, users!supplier_id(display_name)'
    )
    .eq('id', id)
    .in('status', ['Published', 'OutOfStock'])
    .single()

  if (error) {
    return null
  }

  // Same flattening as getPublishedListings() — see that file's comment.
  const { users, ...listing } = data as unknown as Omit<PublicListing, 'supplier_display_name'> & {
    users: { display_name: string | null } | null
  }

  return { ...listing, supplier_display_name: users?.display_name ?? null }
}