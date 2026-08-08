import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListing } from '../types'

// Deliberately separate from the authenticated supplier queries
// (getMyListings, getListingForEdit, etc.): this is a public read with no
// dependency on the current user, supplier ownership, or verification —
// just status = Published and the approved public column list. RLS
// (listings_select_published) is the ultimate backstop, but the column
// selection here is what keeps supplier_id and other non-public fields
// out of the result regardless.
export async function getPublishedListings(
  supabase: SupabaseClient
): Promise<PublicListing[]> {
  const { data, error } = await supabase
    .from('listings')
    .select(
      'id, title, description, brand, category, pieces_per_bale, price, available_quantity, declared_grade, created_at'
    )
    .eq('status', 'Published')
    .order('created_at', { ascending: false })

  if (error) {
    return []
  }

  return data as PublicListing[]
}