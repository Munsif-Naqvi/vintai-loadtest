import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListing } from '../types'

// Public read, independent of the current user. The explicit column list
// keeps supplier_id and other private fields out; RLS
// (listings_select_published) is the backstop. Includes OutOfStock so
// sold-out listings stay visible with a badge. Optional `limit` for the
// homepage preview.
export async function getPublishedListings(
  supabase: SupabaseClient,
  limit?: number
): Promise<PublicListing[]> {
  let query = supabase
    .from('listings')
    .select(
      'id, title, description, brand, category, pieces_per_bale, price, available_quantity, declared_grade, status, created_at, users!supplier_id(display_name)'
    )
    .in('status', ['Published', 'OutOfStock'])
    .order('created_at', { ascending: false })

  if (limit !== undefined) {
    query = query.limit(limit)
  }

  const { data, error } = await query

  if (error) {
    return []
  }

  // Embeds the supplier's public display_name and flattens it.
  return (
    data as unknown as (Omit<PublicListing, 'supplier_display_name'> & {
      users: { display_name: string | null } | null
    })[]
  ).map(({ users, ...listing }) => ({
    ...listing,
    supplier_display_name: users?.display_name ?? null,
  }))
}