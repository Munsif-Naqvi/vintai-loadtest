import { SEARCH_QUERY_MAX_LENGTH, normalizeSearchQuery, type RawSearchParams } from '@/features/listings/validation/search-listings'

// URL state of /suppliers: ?q=<name>&live=1. Parsed leniently, like
// /listings: the URL is user-editable, so anything invalid falls back to
// its default instead of failing the page.
//   q     trimmed, whitespace collapsed, cut to 100 characters (the
//         database's bound); blank = every supplier
//   live  "1" or "true" = only suppliers live now
export interface SupplierDirectoryState {
  query: string | null
  liveOnly: boolean
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

export function parseSupplierDirectoryParams(raw: RawSearchParams): SupplierDirectoryState {
  // Cut by code point, never mid-character.
  const query = Array.from(normalizeSearchQuery(first(raw.q) ?? ''))
    .slice(0, SEARCH_QUERY_MAX_LENGTH)
    .join('')
    .trim()
  const live = first(raw.live)
  return { query: query === '' ? null : query, liveOnly: live === '1' || live === 'true' }
}

// The inverse: defaults are left out, so one state has one URL.
export function buildSupplierDirectoryHref(state: Partial<SupplierDirectoryState>): string {
  const params = new URLSearchParams()
  if (state.query) params.set('q', state.query)
  if (state.liveOnly) params.set('live', '1')
  const query = params.toString()
  return query ? `/suppliers?${query}` : '/suppliers'
}

export function supplierProfileHref(supplierId: string): string {
  return `/suppliers/${supplierId}`
}
