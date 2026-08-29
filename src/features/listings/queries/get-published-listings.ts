import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListing } from '../types'

// Deliberately separate from the authenticated supplier queries
// (getMyListings, getListingForEdit, etc.): this is a public read with no
// dependency on the current user, supplier ownership, or verification —
// just status IN (Published, OutOfStock) and the approved public column
// list. RLS (listings_select_published) is the ultimate backstop, but the
// column selection here is what keeps supplier_id and other non-public
// fields out of the result regardless.
//
// Includes OutOfStock (product decision, 2026-08-19): a sold-out listing
// stays visible in the marketplace with a status badge, rather than
// disappearing — the UI is responsible for rendering that badge; this
// query's only job is to include the row and its status.
//
// Refinement 9 (2026-08-28): optional `limit` — the homepage's discovery
// preview passes a small number (e.g. 12) so it fetches only a preview's
// worth of rows rather than the entire catalogue and slicing it in the
// UI; the full /listings page calls this exactly as before (no limit
// argument), so its own behavior is completely unchanged. Same
// status filter, same public column list, same ordering either way —
// this only ever caps row count, never changes what's included or how
// it's sorted.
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

  // users!supplier_id is a public.users read (users_select_public RLS —
  // no auth/verification fields selected, just display_name), embedded
  // via PostgREST's to-one hint on the supplier_id FK. Flattened here so
  // callers get a plain supplier_display_name field rather than a nested
  // relation shape.
  return (
    data as unknown as (Omit<PublicListing, 'supplier_display_name'> & {
      users: { display_name: string | null } | null
    })[]
  ).map(({ users, ...listing }) => ({
    ...listing,
    supplier_display_name: users?.display_name ?? null,
  }))
}