import type { SupabaseClient } from '@supabase/supabase-js'
import type { Listing } from '../types'

// Follows the same pattern as getProfileById(): accepts an already-created
// Supabase client and the relevant ID, no Next.js request/response
// coupling. Ownership is expressed directly in the query (.eq
// ('supplier_id', ...)) — this never fetches all listings and filters
// client-side.
export async function getMyListings(
  supabase: SupabaseClient,
  supplierId: string
): Promise<Listing[]> {
  const { data, error } = await supabase
    .from('listings')
    .select(
      'id, title, brand, category, price, available_quantity, pieces_per_bale, declared_grade, status, created_at'
    )
    .eq('supplier_id', supplierId)
    .order('created_at', { ascending: false })

  if (error) {
    return []
  }

  return data as Listing[]
}