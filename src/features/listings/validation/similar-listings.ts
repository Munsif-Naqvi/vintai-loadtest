import { isUuid, SEARCH_PAGE_MAX, SEARCH_PAGE_SIZE, type RawSearchParams } from './search-listings'

// "Similar items" and its /listings?similar_to= mode. Ranking lives in
// public.similar_listings(); these bounds mirror its own.
export const SIMILAR_LIMIT_MAX = 50
export const SIMILAR_OFFSET_MAX = 1000
// Cards in the listing page's "Similar items" and "More from" sections.
export const LISTING_PAGE_SECTION_LIMIT = 4

// The URL parameter that switches /listings into similarity mode.
export const SIMILAR_TO_PARAM = 'similar_to'

// One fixed ranking, so these are dropped (and the page says so) rather
// than combined.
const IGNORED_IN_SIMILAR_MODE = ['q', 'category', 'supplier', 'grade', 'min', 'max', 'stock', 'sort'] as const

export interface SimilarModeParams {
  // Lowercased; null when present but not a listing id.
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

// null without similar_to. A malformed id still means similarity mode: the
// page says the reference can't be found, never falls back to browsing.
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

export function buildSimilarHref(listingId: string, page = 1): string {
  const params = new URLSearchParams({ [SIMILAR_TO_PARAM]: listingId })
  if (page > 1) params.set('page', String(page))
  return `/listings?${params.toString()}`
}
