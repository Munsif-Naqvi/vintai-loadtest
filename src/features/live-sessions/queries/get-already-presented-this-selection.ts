import type { SupabaseClient } from '@supabase/supabase-js'

interface SelectionRow {
  listing_id: string
  created_at?: string
}

// Shared by getUpcomingListingsForLiveSession (which filters
// already-presented listings out entirely, for viewers) and
// getSelectedListingsForLiveSession (which surfaces the same fact as a
// `presented` flag instead, for the supplier's own Upcoming Listings
// panel — Refinement 3's "Presented" badge). One place computing
// "has this listing been presented since ITS CURRENT selection row was
// created" — not just "has it ever been presented in this session" —
// so both consumers agree, and Refinement 2's remove/re-add reset
// (a fresh selection row postdates any earlier presentation) keeps
// working the same way for both.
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
    // No created_at on the selection row (shouldn't happen against the
    // real schema — it's NOT NULL — but falls back to "always counts as
    // presented" rather than risk showing something already shown).
    result.set(
      selection.listing_id,
      presentedAt !== undefined && presentedAt >= (selection.created_at ?? '')
    )
  }

  return result
}
