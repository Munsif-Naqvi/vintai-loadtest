import { LISTING_CATEGORIES } from './create-listing'
import { normalizeSearchQuery, SEARCH_QUERY_MAX_LENGTH } from './search-listings'
import type { Listing } from '../types'

// Filters for the supplier's own listings page (/supplier/listings).
// All state lives in the URL, e.g.
//   /supplier/listings?status=published&category=Shorts&q=denim
// so filters survive refresh, sharing and back/forward.

type ListingStatus = Listing['status']
type ListingCategory = (typeof LISTING_CATEGORIES)[number]

// URL value -> stored status. The order is the order of the status chips.
export const SUPPLIER_LISTING_STATUS_FILTERS = [
  { param: 'draft', status: 'Draft', label: 'Draft' },
  { param: 'published', status: 'Published', label: 'Published' },
  { param: 'out_of_stock', status: 'OutOfStock', label: 'Out of Stock' },
  { param: 'archived', status: 'Archived', label: 'Archived' },
] as const satisfies readonly { param: string; status: ListingStatus; label: string }[]

export interface SupplierListingFilters {
  // null = all statuses / all categories / no title search.
  status: ListingStatus | null
  category: ListingCategory | null
  query: string | null
}

export const NO_SUPPLIER_LISTING_FILTERS: SupplierListingFilters = { status: null, category: null, query: null }

type RawParams = Record<string, string | string[] | undefined>

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

// Unknown values are ignored (treated as "all"), never an error. The
// title search is whitespace-normalized and cut to the same length limit
// as marketplace search, by code point.
export function parseSupplierListingFilters(raw: RawParams): SupplierListingFilters {
  const statusParam = first(raw.status)
  const status = SUPPLIER_LISTING_STATUS_FILTERS.find((option) => option.param === statusParam)?.status ?? null

  const categoryParam = first(raw.category)
  const category = (LISTING_CATEGORIES as readonly string[]).includes(categoryParam ?? '')
    ? (categoryParam as ListingCategory)
    : null

  const query = Array.from(normalizeSearchQuery(first(raw.q) ?? ''))
    .slice(0, SEARCH_QUERY_MAX_LENGTH)
    .join('')
    .trim()

  return { status, category, query: query === '' ? null : query }
}

export function hasActiveSupplierListingFilters(filters: SupplierListingFilters): boolean {
  return filters.status !== null || filters.category !== null || filters.query !== null
}

export function statusParam(status: ListingStatus | null): string | null {
  return SUPPLIER_LISTING_STATUS_FILTERS.find((option) => option.status === status)?.param ?? null
}

// The URL for a set of filters; defaults are left out, so no filters is
// plain /supplier/listings (the reset link).
export function buildSupplierListingsHref(filters: Partial<SupplierListingFilters>): string {
  const params = new URLSearchParams()
  const status = statusParam(filters.status ?? null)
  if (status) params.set('status', status)
  if (filters.category) params.set('category', filters.category)
  if (filters.query) params.set('q', filters.query)
  const search = params.toString()
  return search ? `/supplier/listings?${search}` : '/supplier/listings'
}
