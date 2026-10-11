import type { SupabaseClient } from '@supabase/supabase-js'

// Cheap existence check (.limit(1)), not a full fetch.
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
    // Fail closed: if the check can't run, don't allow going live.
    return false
  }

  return (data?.length ?? 0) > 0
}