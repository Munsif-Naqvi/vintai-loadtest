import { isUuid, SEARCH_PAGE_MAX, SEARCH_PAGE_SIZE, type RawSearchParams } from './search-listings'

// "Similar items" on a listing page, and its View All results mode on
// /listings (?similar_to=<listingId>). Ranking lives in
// public.similar_listings() (supabase/migrations/20261018120000_similar_listings.sql);
// the bounds below mirror the ones it enforces.
export const SIMILAR_LIMIT_MAX = 50
export const SIMILAR_OFFSET_MAX = 1000
// Cards in the listing page's "Similar items" and "More from this
// supplier" sections.
export const LISTING_PAGE_SECTION_LIMIT = 4

// The URL parameter that switches /listings into similarity mode.
export const SIMILAR_TO_PARAM = 'similar_to'

// The search parameters similarity mode ignores. Similar results are one
// fixed ranking for one reference listing, so a keyword, filter or sort
// in the same URL is dropped (and the page says so) rather than combined.
const IGNORED_IN_SIMILAR_MODE = ['q', 'category', 'supplier', 'grade', 'min', 'max', 'stock', 'sort'] as const

export interface SimilarModeParams {
  // The reference listing id (lowercased), or null when the parameter is
  // present but not a listing id (a malformed URL).
  listingId: string | null
  page: number
  limit: number
  offset: number
  // Search parameters present in the URL that this mode ignores.
  ignoredParams: string[]
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

// null when the URL has no similar_to parameter (normal /listings).
// Otherwise similarity mode, even for a malformed id: the page must then
// say the reference can't be found, never fall back to plain browsing.
//   page  whole number, clamped to 1..SEARCH_PAGE_MAX (same as search)
export function parseSimilarModeParams(raw: RawSearchParams): SimilarModeParams | null {
  const value = first(raw[SIMILAR_TO_PARAM])
  if (value === undefined) return null

  const trimmed = value.trim()
  const requestedPage = Number.parseInt(first(raw.page) ?? '', 10)
  const page = Number.isFinite(requestedPage) ? Math.min(Math.max(requestedPage, 1), SEARCH_PAGE_MAX) : 1

  return {
    listingId: isUuid(trimmed) ? trimmed.toLowerCase() : null,
    page,
    limit: SEARCH_PAGE_SIZE,
    offset: (page - 1) * SEARCH_PAGE_SIZE,
    ignoredParams: IGNORED_IN_SIMILAR_MODE.filter((name) => (first(raw[name]) ?? '').trim() !== ''),
  }
}

// The /listings URL listing items similar to `listingId`. `page` is only
// written when > 1.
export function buildSimilarHref(listingId: string, page = 1): string {
  const params = new URLSearchParams({ [SIMILAR_TO_PARAM]: listingId })
  if (page > 1) params.set('page', String(page))
  return `/listings?${params.toString()}`
}
