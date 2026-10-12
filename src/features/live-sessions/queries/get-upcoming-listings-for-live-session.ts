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

// "Upcoming" = selected and not presented since this selection row was
// created (see getAlreadyPresentedThisSelection). A listing removed and
// re-added gets a fresh row, so older presentations stop counting. The
// active listing is excluded by the same rule, since present_listing()
// inserts its presentations row as it becomes active.
//
// Shared by the supplier present page and the reseller watch page; RLS
// scopes what each caller sees. Two simple queries filtered in app code,
// since the query builder can't express the exclusion as one call and
// this isn't a hot path.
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