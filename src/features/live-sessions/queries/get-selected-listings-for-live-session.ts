import type { SupabaseClient } from '@supabase/supabase-js'

export interface SelectedListing {
  id: string
  title: string
  brand: string
  category: string
  price: number
  declared_grade: 'A' | 'B'
  // Option B: whether a presentations row already exists for this
  // listing within this live session — i.e. it's been presented at
  // least once before, regardless of whether it's currently active.
  // Purely informational, derived at read time from the EXISTING
  // presentations table, never stored on the selection row itself.
  already_shown: boolean
}

// Reused by both the supplier's present page and the reseller's watch
// page — deliberately ONE function, not two. RLS
// (live_session_selected_listings_select_public /
// _select_own) transparently scopes what's visible depending on who's
// asking; this function doesn't need to know or care which caller it
// is.
//
// Two queries, not one complex join: the Supabase JS query builder
// doesn't express "does a matching presentations row exist" as a clean
// per-row boolean via a single call, and this runs infrequently (page
// load, not a hot path) — a second, small query against presentations
// merged in application code is simpler and just as correct.
export async function getSelectedListingsForLiveSession(
  supabase: SupabaseClient,
  liveSessionId: string
): Promise<SelectedListing[]> {
  const { data: selections, error: selectionsError } = await supabase
    .from('live_session_selected_listings')
    .select('listing_id, listings(id, title, brand, category, price, declared_grade)')
    .eq('live_session_id', liveSessionId)

  if (selectionsError || !selections) {
    return []
  }

  const listingIds = selections
    .map((row) => (row as unknown as { listing_id: string }).listing_id)
    .filter(Boolean)

  if (listingIds.length === 0) {
    return []
  }

  // Which of these listing_ids already have at least one presentations
  // row in this session — the "shown earlier" signal. RLS on
  // presentations already scopes this the same way (public for
  // Scheduled/Live sessions, own for the supplier), so no extra
  // filtering is needed here either.
  const { data: presented } = await supabase
    .from('presentations')
    .select('listing_id')
    .eq('live_session_id', liveSessionId)
    .in('listing_id', listingIds)

  const alreadyShownIds = new Set(
    (presented ?? []).map((row) => (row as { listing_id: string }).listing_id)
  )

  return selections
    .map((row) => {
      const listing = (row as unknown as { listings: SelectedListing | null }).listings
      if (!listing) {
        return null
      }
      return { ...listing, already_shown: alreadyShownIds.has(listing.id) }
    })
    .filter((listing): listing is SelectedListing => listing !== null)
}