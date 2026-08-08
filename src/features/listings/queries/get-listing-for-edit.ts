import type { SupabaseClient } from '@supabase/supabase-js'
import type { ListingDetail } from '../types'

// Same pattern as getProfileById()/getMyListings(): accepts an
// already-created Supabase client and the relevant IDs, no Next.js
// coupling. Ownership is expressed directly in the query
// (.eq('supplier_id', supplierId)) — this never fetches the listing and
// checks ownership afterward in application code.
export async function getListingForEdit(
  supabase: SupabaseClient,
  listingId: string,
  supplierId: string
): Promise<ListingDetail | null> {
  const { data, error } = await supabase
    .from('listings')
    .select(
      'id, title, description, brand, category, pieces_per_bale, price, available_quantity, declared_grade, status'
    )
    .eq('id', listingId)
    .eq('supplier_id', supplierId)
    .single()

  if (error) {
    return null
  }

  return data as ListingDetail
}