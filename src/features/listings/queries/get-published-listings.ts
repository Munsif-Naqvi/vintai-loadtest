import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListing } from '../types'

// Deliberately separate from the authenticated supplier queries
// (getMyListings, getListingForEdit, etc.): this is a public read with no
// dependency on the current user, supplier ownership, or verification —
// just status IN (Published, OutOfStock) and the approved public column
// list. RLS (listings_select_published) is the ultimate backstop, but the
// column selection here is what keeps supplier_id and other non-public
// fields out of the result regardless.
//
// Includes OutOfStock (product decision, 2026-08-19): a sold-out listing
// stays visible in the marketplace with a status badge, rather than
// disappearing — the UI is responsible for rendering that badge; this
// query's only job is to include the row and its status.
export async function getPublishedListings(
  supabase: SupabaseClient
): Promise<PublicListing[]> {
  const { data, error } = await supabase
    .from('listings')
    .select(
      'id, title, description, brand, category, pieces_per_bale, price, available_quantity, declared_grade, status, created_at'
    )
    .in('status', ['Published', 'OutOfStock'])
    .order('created_at', { ascending: false })

  if (error) {
    return []
  }

  return data as PublicListing[]
}