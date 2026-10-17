import type { SupabaseClient } from '@supabase/supabase-js'
import { searchListings } from './search-listings'
import { hasActiveSearchFilters, type ListingSearchInput } from '../validation/search-listings'
import type { ListingSearchItem, ListingSearchPage, SearchInterpretation } from '../types'

export const SEARCH_FALLBACK_LIMIT = 8

// What the /listings page should show. Every database call goes through
// searchListings()'s explicit ok/error result, so a failure is always
// `error`, never one of the empty states.
export type SearchPageView =
  // No query and no filters, and there are no public listings at all.
  | { kind: 'empty_catalogue' }
  // The main search failed; recoverable by retrying the same URL.
  | { kind: 'error' }
  | { kind: 'results'; page: ListingSearchPage }
  // No listing satisfies the whole query, but some come close (another
  // brand's product, or a match for the words that exist). Always shown as
  // a separate, labelled group; never presented as direct matches.
  | { kind: 'alternatives'; page: ListingSearchPage; interpretation: SearchInterpretation }
  // Matches exist, but the requested page is beyond them.
  | { kind: 'past_end'; total: number; lastPage: number }
  // The query has relevant matches, but the active filters exclude all
  // of them. No recommendations: they would contradict the filters.
  | { kind: 'filtered_out' }
  // The query has no relevant matches at all. `fallback` holds recently
  // added listings that satisfy every active filter (possibly none);
  // `filtersActive` lets the page word the message accordingly.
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

  // With no query this is plain browsing: the same function, query null,
  // so browse and search share eligibility, sorting and pagination.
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

  // Zero direct results for a query. First: did the filters remove real
  // matches? (Checked before alternatives, so "Nike hoodies" + a grade that
  // no Nike hoodie has says "no listings match your filters", not "no Nike
  // hoodies".)
  if (filtersActive) {
    const unfiltered = await searchListings(supabase, {
      ...withoutFilters(input),
      sort: 'relevance',
      limit: 1,
      offset: 0,
      scope: 'direct',
    })
    if (!unfiltered.ok) {
      // Can't tell which case applies, so claim neither and recommend
      // nothing: a plain "no matches with these filters" state.
      return { kind: 'no_matches', fallback: [], filtersActive }
    }
    if (unfiltered.data.total > 0) {
      return { kind: 'filtered_out' }
    }
  }

  // The query has no direct matches at all. Offer alternatives (same
  // filters, sort and page), if the database finds any.
  const alternatives = await searchListings(supabase, { ...input, scope: 'alternatives' })
  if (alternatives.ok && alternatives.data.total > 0 && alternatives.data.interpretation) {
    const { items: altItems, total: altTotal, limit: altLimit } = alternatives.data
    return altItems.length > 0
      ? { kind: 'alternatives', page: alternatives.data, interpretation: alternatives.data.interpretation }
      : { kind: 'past_end', total: altTotal, lastPage: Math.ceil(altTotal / altLimit) }
  }

  // Nothing relevant. Recommend recently added listings, restricted by the
  // same filters, so nothing shown violates them.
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
