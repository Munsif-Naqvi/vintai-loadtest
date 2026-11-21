import type { SupabaseClient } from '@supabase/supabase-js'
import { searchListings } from './search-listings'
import { hasActiveSearchFilters, type ListingSearchInput } from '../validation/search-listings'
import type { ListingSearchItem, ListingSearchPage, SearchInterpretation } from '../types'

export const SEARCH_FALLBACK_LIMIT = 8

// What /listings shows. A database failure is always `error`, never an
// empty state.
export type SearchPageView =
  // No query and no filters, and there are no public listings at all.
  | { kind: 'empty_catalogue' }
  // The main search failed; recoverable by retrying the same URL.
  | { kind: 'error' }
  | { kind: 'results'; page: ListingSearchPage }
  // No direct match, but near-misses exist: always a separate, labelled
  // group, never presented as direct matches.
  | { kind: 'alternatives'; page: ListingSearchPage; interpretation: SearchInterpretation }
  // Matches exist, but the requested page is beyond them.
  | { kind: 'past_end'; total: number; lastPage: number }
  // Relevant matches exist but the filters exclude them all (no
  // recommendations: they'd contradict the filters).
  | { kind: 'filtered_out' }
  // No relevant matches. `fallback`: recent listings satisfying every
  // active filter (possibly none).
  | { kind: 'no_matches'; fallback: ListingSearchItem[]; filtersActive: boolean }
  // No query, and the filters alone match nothing.
  | { kind: 'no_filter_matches' }

function withoutFilters(input: ListingSearchInput): ListingSearchInput {
  return { ...input, category: null, supplierId: null, brand: null, grade: null, minPrice: null, maxPrice: null, inStockOnly: false }
}

export async function getSearchPageData(
  supabase: SupabaseClient,
  input: ListingSearchInput
): Promise<SearchPageView> {
  const filtersActive = hasActiveSearchFilters(input)

  // No query = browsing, through the same function so browse and search
  // share eligibility, sorting and pagination.
  const main = await searchListings(supabase, input)
  if (!main.ok) {
    return { kind: 'error' }
  }

  const { total, items, limit } = main.data
  if (total > 0) {
    return items.length > 0
      ? { kind: 'results', page: main.data }
      : { kind: 'past_end', total, lastPage: Math.ceil(total / limit) }
  }

  if (input.query === null) {
    return filtersActive ? { kind: 'no_filter_matches' } : { kind: 'empty_catalogue' }
  }

  // Check filters first, so "Nike hoodies" + a grade no Nike hoodie has
  // says "no listings match your filters", not "no Nike hoodies".
  if (filtersActive) {
    const unfiltered = await searchListings(supabase, {
      ...withoutFilters(input),
      sort: 'relevance',
      limit: 1,
      offset: 0,
      scope: 'direct',
    })
    if (!unfiltered.ok) {
      // Can't tell which case applies: claim neither, recommend nothing.
      return { kind: 'no_matches', fallback: [], filtersActive }
    }
    if (unfiltered.data.total > 0) {
      return { kind: 'filtered_out' }
    }
  }

  // No direct matches: offer alternatives (same filters, sort and page).
  const alternatives = await searchListings(supabase, { ...input, scope: 'alternatives' })
  if (alternatives.ok && alternatives.data.total > 0 && alternatives.data.interpretation) {
    const { items: altItems, total: altTotal, limit: altLimit } = alternatives.data
    return altItems.length > 0
      ? { kind: 'alternatives', page: alternatives.data, interpretation: alternatives.data.interpretation }
      : { kind: 'past_end', total: altTotal, lastPage: Math.ceil(altTotal / altLimit) }
  }

  // Nothing relevant: recent listings, within the same filters.
  const fallback = await searchListings(supabase, {
    ...input,
    query: null,
    sort: 'newest',
    limit: SEARCH_FALLBACK_LIMIT,
    offset: 0,
    scope: 'direct',
  })

  return {
    kind: 'no_matches',
    fallback: fallback.ok ? fallback.data.items : [],
    filtersActive,
  }
}
