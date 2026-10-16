import type { SupabaseClient } from '@supabase/supabase-js'
import { getSimilarListings } from './get-similar-listings'
import type { SimilarModeParams } from '../validation/similar-listings'
import type { SimilarListingsPage } from '../types'

type Reference = NonNullable<SimilarListingsPage['reference']>

// What /listings?similar_to=<id> shows. One similar_listings() call; a
// failure is `error`, never an empty state, and a reference that can't be
// resolved is `unavailable_reference`, never plain browsing or a keyword
// search.
export type SimilarPageView =
  // The id is malformed, or no public listing has it (missing, deleted,
  // Draft, Archived): indistinguishable, as on the listing page.
  | { kind: 'unavailable_reference' }
  // The database call failed; recoverable by retrying the same URL.
  | { kind: 'error' }
  | { kind: 'results'; reference: Reference; page: SimilarListingsPage }
  // The reference exists but nothing is similar enough.
  | { kind: 'no_results'; reference: Reference }
  // Results exist, but the requested page is beyond them.
  | { kind: 'past_end'; reference: Reference; total: number; lastPage: number }

export async function getSimilarPageData(
  supabase: SupabaseClient,
  params: SimilarModeParams
): Promise<SimilarPageView> {
  if (params.listingId === null) {
    return { kind: 'unavailable_reference' }
  }

  const result = await getSimilarListings(supabase, params.listingId, { limit: params.limit, offset: params.offset })
  if (!result.ok) {
    return { kind: 'error' }
  }

  const { reference, total, items, limit } = result.data
  if (reference === null) {
    return { kind: 'unavailable_reference' }
  }
  if (total === 0) {
    return { kind: 'no_results', reference }
  }
  return items.length > 0
    ? { kind: 'results', reference, page: result.data }
    : { kind: 'past_end', reference, total, lastPage: Math.ceil(total / limit) }
}
