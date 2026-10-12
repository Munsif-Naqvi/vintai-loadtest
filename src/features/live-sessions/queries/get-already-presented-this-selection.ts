import type { SupabaseClient } from '@supabase/supabase-js'

interface SelectionRow {
  listing_id: string
  created_at?: string
}

// "Presented since this listing's current selection row was created",
// so a removed and re-added listing starts fresh. Shared by
// getUpcomingListingsForLiveSession (filters these out for viewers) and
// getSelectedListingsForLiveSession (the supplier's "Presented" badge).
export async function getAlreadyPresentedThisSelection(
  supabase: SupabaseClient,
  liveSessionId: string,
  selections: SelectionRow[]
): Promise<Map<string, boolean>> {
  const listingIds = selections.map((row) => row.listing_id).filter(Boolean)
  const result = new Map<string, boolean>()

  if (listingIds.length === 0) {
    return result
  }

  const { data: presented } = await supabase
    .from('presentations')
    .select('listing_id, started_at')
    .eq('live_session_id', liveSessionId)
    .in('listing_id', listingIds)

  // Most recent presentation start per listing, for this session.
  const latestPresentedAt = new Map<string, string>()
  for (const row of (presented ?? []) as { listing_id: string; started_at: string }[]) {
    const current = latestPresentedAt.get(row.listing_id)
    if (!current || row.started_at > current) {
      latestPresentedAt.set(row.listing_id, row.started_at)
    }
  }

  for (const selection of selections) {
    const presentedAt = latestPresentedAt.get(selection.listing_id)
    // created_at is NOT NULL; if missing anyway, treat it as presented.
    result.set(
      selection.listing_id,
      presentedAt !== undefined && presentedAt >= (selection.created_at ?? '')
    )
  }

  return result
}
