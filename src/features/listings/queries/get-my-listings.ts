import type { SupabaseClient } from '@supabase/supabase-js'
import type { Listing } from '../types'

// Ownership is in the query (.eq('supplier_id', ...)).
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