import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListing } from '../types'

// Public read filtered in the query to Published/OutOfStock. Draft,
// Archived and missing ids all return null, indistinguishably.
// OutOfStock is included so a sold-out listing's page shows "Sold Out"
// instead of 404ing.
async function fetchPublishedListing(
  supabase: SupabaseClient,
  id: string
): Promise<{ listing: PublicListing; supplierId: string } | null> {
  const { data, error } = await supabase
    .from('listings')
    .select(
      'id, title, description, brand, category, pieces_per_bale, price, available_quantity, declared_grade, status, created_at, supplier_id, users!supplier_id(display_name)'
    )
    .eq('id', id)
    .in('status', ['Published', 'OutOfStock'])
    .single()

  if (error) {
    return null
  }

  // Flatten the embedded supplier display name; supplier_id is kept apart
  // so it never ends up on a PublicListing.
  const { users, supplier_id, ...listing } = data as unknown as Omit<PublicListing, 'supplier_display_name'> & {
    supplier_id: string
    users: { display_name: string | null } | null
  }

  return { listing: { ...listing, supplier_display_name: users?.display_name ?? null }, supplierId: supplier_id }
}

export async function getPublishedListingById(
  supabase: SupabaseClient,
  id: string
): Promise<PublicListing | null> {
  return (await fetchPublishedListing(supabase, id))?.listing ?? null
}

// The same read, plus the supplier's id, for the listing page's "More
// from this supplier" (and its /listings?supplier=<id> View All). A
// supplier id is already public (supplier profile URLs).
export async function getPublishedListingWithSupplier(
  supabase: SupabaseClient,
  id: string
): Promise<{ listing: PublicListing; supplierId: string } | null> {
  return fetchPublishedListing(supabase, id)
}
