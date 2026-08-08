import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListing } from '../types'

// Same public-read pattern as getPublishedListings(): no dependency on
// the current user, ownership, or verification. Both conditions —
// id = requested id AND status = Published — are enforced directly in
// the query, not fetched-then-filtered. A Draft/Archived/OutOfStock
// listing, or a nonexistent id, simply matches no row and returns null;
// the caller cannot distinguish "doesn't exist" from "exists but private"
// from this result, by design.
export async function getPublishedListingById(
  supabase: SupabaseClient,
  id: string
): Promise<PublicListing | null> {
  const { data, error } = await supabase
    .from('listings')
    .select(
      'id, title, description, brand, category, pieces_per_bale, price, available_quantity, declared_grade, created_at'
    )
    .eq('id', id)
    .eq('status', 'Published')
    .single()

  if (error) {
    return null
  }

  return data as PublicListing
}