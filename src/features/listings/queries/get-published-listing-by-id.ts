import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListing } from '../types'

// Public read filtered in the query to Published/OutOfStock. Draft,
// Archived and missing ids all return null, indistinguishably.
// OutOfStock is included so a sold-out listing's page shows "Sold Out"
// instead of 404ing.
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

  // Flatten the embedded supplier display name.
  const { users, ...listing } = data as unknown as Omit<PublicListing, 'supplier_display_name'> & {
    users: { display_name: string | null } | null
  }

  return { ...listing, supplier_display_name: users?.display_name ?? null }
}