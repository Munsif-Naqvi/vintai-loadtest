import type { SupabaseClient } from '@supabase/supabase-js'
import type { ListingDetail } from '../types'

// Ownership is in the query (.eq('supplier_id', supplierId)).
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