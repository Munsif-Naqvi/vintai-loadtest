import type { SupabaseClient } from '@supabase/supabase-js'
import type { ListingGrade } from '@/features/listings/validation/create-listing'
import { getAlreadyPresentedThisSelection } from './get-already-presented-this-selection'

export interface UpcomingListing {
  id: string
  title: string
  brand: string
  category: string
  price: number
  declared_grade: ListingGrade
}

// Simplified design (2026-08-26, revised from the original Option A+B):
// "Upcoming" now means exactly one thing — selected, and never yet
// presented since THIS selection was made. No "already shown" tag, no
// keeping a presented listing in the list.
//
// Refinement 2 (2026-08-28): "already presented" is scoped to the
// current selection row, not the listing's full presentation history —
// see getAlreadyPresentedThisSelection (shared with
// getSelectedListingsForLiveSession, Refinement 3's "Presented" badge)
// for exactly how. In short: a listing that's been removed from the
// selection and re-added gets a fresh selection row (a new created_at),
// so an OLD presentation (from before the removal) no longer counts
// against it — it reappears here until presented again. The listing's
// full presentation history is never touched by this — old
// presentations rows are preserved exactly as before; they simply stop
// being relevant to a selection that postdates them. This also still
// means the currently-active listing needs no special exclusion of its
// own: present_listing() inserts its presentations row synchronously as
// part of the same switch that makes it active, and that row's
// started_at is always after the selection that made it eligible to
// present, so it's excluded by the same rule as any other
// presented-this-selection listing.
//
// Reused by both the supplier's present page and the reseller's watch
// page — deliberately ONE function, not two. RLS
// (live_session_selected_listings_select_public / _select_own,
// presentations_select_public / _select_own) transparently scopes what's
// visible depending on who's asking. (The supplier's own present page
// additionally needs the selection WITHOUT this "already presented"
// filter — see getSelectedListingsForLiveSession — since a previously
// presented listing must stay visible there, not just here.)
//
// Two queries, not one complex join: the Supabase JS query builder
// doesn't express "exclude rows with a matching presentations row" as a
// clean single call, and this runs infrequently (page load / a realtime
// event, not a hot path) — a second, small query against presentations,
// used to filter in application code, is simpler and just as correct.
export async function getUpcomingListingsForLiveSession(
  supabase: SupabaseClient,
  liveSessionId: string
): Promise<UpcomingListing[]> {
  const { data: selections, error: selectionsError } = await supabase
    .from('live_session_selected_listings')
    .select('listing_id, created_at, listings(id, title, brand, category, price, declared_grade)')
    .eq('live_session_id', liveSessionId)

  if (selectionsError || !selections) {
    return []
  }

  const rows = selections as unknown as {
    listing_id: string
    created_at?: string
    listings: UpcomingListing | null
  }[]

  const alreadyPresented = await getAlreadyPresentedThisSelection(supabase, liveSessionId, rows)

  return rows
    .map((row) => (alreadyPresented.get(row.listing_id) ? null : row.listings))
    .filter((listing): listing is UpcomingListing => listing !== null)
}