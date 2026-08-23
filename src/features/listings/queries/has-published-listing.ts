import type { SupabaseClient } from '@supabase/supabase-js'

// Deliberately not built on top of getMyListings() — that function
// fetches every listing regardless of status (by design, for the
// listing-management page), which would be wasteful here: this only
// ever needs to know whether at least one row exists, not the listings
// themselves. `.limit(1)` plus checking row presence keeps this a cheap
// existence check rather than a full fetch.
export async function hasPublishedListing(
  supabase: SupabaseClient,
  supplierId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from('listings')
    .select('id')
    .eq('supplier_id', supplierId)
    .eq('status', 'Published')
    .limit(1)

  if (error) {
    // Fails closed: if this check itself can't run, treat it the same as
    // "no published listing found" rather than silently letting a
    // supplier go live on an unverified assumption. Matches this
    // project's general preference for explicit, safe defaults over
    // optimistic ones on a gate that blocks an action.
    return false
  }

  return (data?.length ?? 0) > 0
}