import type { SupabaseClient } from '@supabase/supabase-js'
import { containsPattern } from '@/lib/supabase/like-pattern'
import type { SupplierListingFilters } from '../validation/supplier-listing-filters'
import type { Listing } from '../types'

// A failed query is never reported as "no listings": callers show an
// error for `ok: false` and an empty state only for an empty success.
export type MyListingsResult = { ok: true; listings: Listing[] } | { ok: false }

// The supplier's own listings with optional status, category and title
// filters, newest first (the same columns and order as getMyListings).
//
// Ownership is in the query (.eq('supplier_id', ...)) and must stay
// there: RLS also lets everyone read Published listings, so RLS alone
// would return other suppliers' listings here.
//
// Title search is a case-insensitive "contains" match (ILIKE). The
// marketplace search (search_listings) can't be reused: it only ever
// returns public Published/OutOfStock listings.
export async function searchMyListings(
  supabase: SupabaseClient,
  supplierId: string,
  filters: SupplierListingFilters
): Promise<MyListingsResult> {
  let query = supabase
    .from('listings')
    .select(
      'id, title, brand, category, price, available_quantity, pieces_per_bale, declared_grade, status, created_at'
    )
    .eq('supplier_id', supplierId)

  if (filters.status) query = query.eq('status', filters.status)
  if (filters.category) query = query.eq('category', filters.category)
  if (filters.query) query = query.ilike('title', containsPattern(filters.query))

  const { data, error } = await query.order('created_at', { ascending: false })

  if (error || !data) {
    return { ok: false }
  }

  return { ok: true, listings: data as Listing[] }
}
