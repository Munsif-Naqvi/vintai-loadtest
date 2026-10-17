import { z } from 'zod'
import { LISTING_CATEGORIES, LISTING_GRADES } from './create-listing'
import { getCuratedBrand } from '../data/curated-brands'

// Shared input rules for listing search (autocomplete and the full results
// page). The bounds mirror public.search_listings() in
// supabase/migrations/20261015120000_listing_search.sql, which enforces
// them again itself; validating here means an invalid request never
// reaches the database.
export const SEARCH_QUERY_MAX_LENGTH = 100
export const SUGGEST_QUERY_MIN_LENGTH = 2
export const SEARCH_PRICE_MAX = 10_000_000
export const SEARCH_LIMIT_MAX = 50
export const SEARCH_OFFSET_MAX = 1000
export const SEARCH_PAGE_SIZE = 24
export const SUGGEST_LIMIT = 5
// The last page whose offset still fits the database's offset bound.
export const SEARCH_PAGE_MAX = Math.floor(SEARCH_OFFSET_MAX / SEARCH_PAGE_SIZE) + 1

export const SEARCH_SORTS = ['relevance', 'newest', 'price_asc', 'price_desc'] as const
export type SearchSort = (typeof SEARCH_SORTS)[number]

// 'direct': listings that satisfy the whole query (a named brand must be
// the listing's brand). 'alternatives': near-misses, only requested when
// there are no direct matches, and always shown as a separate group.
// Not part of the URL: the page decides when to ask for alternatives.
export const SEARCH_SCOPES = ['direct', 'alternatives'] as const
export type SearchScope = (typeof SEARCH_SCOPES)[number]

// Trim and collapse runs of whitespace. Matching normalization (case,
// apostrophes, punctuation) happens in the database's search_normalize(),
// so it can't drift from the stored search columns.
export function normalizeSearchQuery(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

const price = z.number().finite().min(0).max(SEARCH_PRICE_MAX)

// A uuid: any 8-4-4-4-12 hex string, as Postgres accepts. Supplier ids
// (public.users.id) and listing ids are uuids; anything else is neither.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SUPPLIER_ID_PATTERN = UUID_PATTERN

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

export function isSupplierId(value: string | null | undefined): value is string {
  return isUuid(value)
}

// Length in characters (code points), as Postgres char_length() counts
// them; String.length counts UTF-16 units, so an emoji would count twice.
function characterCount(value: string): number {
  return Array.from(value).length
}

// Strict schema: exactly what search_listings() accepts. The query module
// refuses anything that fails it.
export const listingSearchInputSchema = z
  .object({
    query: z
      .string()
      .refine((value) => characterCount(value) <= SEARCH_QUERY_MAX_LENGTH, 'Search query is too long.')
      .nullable(),
    category: z.enum(LISTING_CATEGORIES).nullable(),
    // Only one supplier's listings (the supplier profile's View All).
    supplierId: z.string().regex(SUPPLIER_ID_PATTERN).nullable(),
    // One curated brand (its slug), matched with its aliases.
    brand: z
      .string()
      .refine((slug) => getCuratedBrand(slug) !== null, 'Unknown brand.')
      .nullable(),
    grade: z.enum(LISTING_GRADES).nullable(),
    minPrice: price.nullable(),
    maxPrice: price.nullable(),
    inStockOnly: z.boolean(),
    sort: z.enum(SEARCH_SORTS),
    scope: z.enum(SEARCH_SCOPES),
    limit: z.number().int().min(1).max(SEARCH_LIMIT_MAX),
    offset: z.number().int().min(0).max(SEARCH_OFFSET_MAX),
  })
  .refine(
    (input) => input.minPrice === null || input.maxPrice === null || input.minPrice <= input.maxPrice,
    { message: 'Minimum price cannot exceed maximum price.', path: ['minPrice'] }
  )

export type ListingSearchInput = z.infer<typeof listingSearchInputSchema>

// Raw URL search params, as a Next.js page receives them.
export type RawSearchParams = Record<string, string | string[] | undefined>

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

function parsePrice(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null
  const parsed = price.safeParse(Number(value))
  return parsed.success ? parsed.data : null
}

function parseEnum<T extends readonly string[]>(options: T, value: string | undefined): T[number] | null {
  return value !== undefined && (options as readonly string[]).includes(value) ? (value as T[number]) : null
}

// Results-page parser. Lenient by design: the URL is user-editable, so an
// invalid or unknown parameter is dropped back to its default instead of
// failing the page. The result always satisfies listingSearchInputSchema.
//   q        trimmed, whitespace collapsed, cut to 100 characters; blank = no query
//   category / grade   must be a known value, otherwise ignored
//   supplier must be a supplier id (uuid), otherwise ignored
//   brand    a curated brand slug (case-insensitive), otherwise ignored
//   min / max          numbers within 0..10,000,000; if min > max both are ignored
//   stock    "1" or "true" = in-stock only
//   sort     known sort, otherwise relevance
//   page     whole number, clamped to 1..SEARCH_PAGE_MAX
export function parseListingSearchParams(raw: RawSearchParams): ListingSearchInput & { page: number } {
  // Cut by code point, never mid-character (an emoji is two UTF-16 units).
  const rawQuery = Array.from(normalizeSearchQuery(first(raw.q) ?? ''))
    .slice(0, SEARCH_QUERY_MAX_LENGTH)
    .join('')
    .trim()

  let minPrice = parsePrice(first(raw.min))
  let maxPrice = parsePrice(first(raw.max))
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    minPrice = null
    maxPrice = null
  }

  const stock = first(raw.stock)
  const requestedPage = Number.parseInt(first(raw.page) ?? '', 10)
  const page = Number.isFinite(requestedPage) ? Math.min(Math.max(requestedPage, 1), SEARCH_PAGE_MAX) : 1

  return {
    query: rawQuery === '' ? null : rawQuery,
    category: parseEnum(LISTING_CATEGORIES, first(raw.category)),
    supplierId: isSupplierId(first(raw.supplier)) ? first(raw.supplier)!.toLowerCase() : null,
    brand: getCuratedBrand(first(raw.brand)?.trim().toLowerCase())?.slug ?? null,
    grade: parseEnum(LISTING_GRADES, first(raw.grade)),
    minPrice,
    maxPrice,
    inStockOnly: stock === '1' || stock === 'true',
    sort: parseEnum(SEARCH_SORTS, first(raw.sort)) ?? 'relevance',
    limit: SEARCH_PAGE_SIZE,
    offset: (page - 1) * SEARCH_PAGE_SIZE,
    scope: 'direct',
    page,
  }
}

// Autocomplete parser. Strict: a suggestion request needs a real query.
export const suggestQuerySchema = z
  .string({ error: 'A search query is required.' })
  .transform(normalizeSearchQuery)
  .pipe(
    z
      .string()
      .refine(
        (value) => characterCount(value) >= SUGGEST_QUERY_MIN_LENGTH,
        `Type at least ${SUGGEST_QUERY_MIN_LENGTH} characters.`
      )
      .refine(
        (value) => characterCount(value) <= SEARCH_QUERY_MAX_LENGTH,
        `Search is limited to ${SEARCH_QUERY_MAX_LENGTH} characters.`
      )
  )

// The input the suggest endpoint passes to the shared query: relevance
// order, no filters, SUGGEST_LIMIT results.
export function toSuggestInput(query: string): ListingSearchInput {
  return {
    query,
    category: null,
    supplierId: null,
    brand: null,
    grade: null,
    minPrice: null,
    maxPrice: null,
    inStockOnly: false,
    sort: 'relevance',
    limit: SUGGEST_LIMIT,
    offset: 0,
    scope: 'direct',
  }
}

// The URL state of a search, as parseListingSearchParams() reads it.
export type ListingSearchUrlState = Pick<
  ListingSearchInput,
  'query' | 'category' | 'supplierId' | 'brand' | 'grade' | 'minPrice' | 'maxPrice' | 'inStockOnly' | 'sort'
>

export function hasActiveSearchFilters(state: ListingSearchUrlState): boolean {
  return (
    state.category !== null ||
    state.supplierId !== null ||
    state.brand !== null ||
    state.grade !== null ||
    state.minPrice !== null ||
    state.maxPrice !== null ||
    state.inStockOnly
  )
}

// The inverse of parseListingSearchParams(): a /listings URL for a state.
// /listings is the one results page (browse, search and filters).
// Defaults are left out, so URLs stay short and one state has one URL.
// `page` is only written when > 1; links that change the query, filters
// or sort simply omit it, which is what resets pagination to page one.
export function buildSearchHref(state: Partial<ListingSearchUrlState>, page = 1): string {
  const params = new URLSearchParams()
  if (state.query) params.set('q', state.query)
  if (state.category) params.set('category', state.category)
  if (state.supplierId) params.set('supplier', state.supplierId)
  if (state.brand) params.set('brand', state.brand)
  if (state.grade) params.set('grade', state.grade)
  if (state.minPrice !== null && state.minPrice !== undefined) params.set('min', String(state.minPrice))
  if (state.maxPrice !== null && state.maxPrice !== undefined) params.set('max', String(state.maxPrice))
  if (state.inStockOnly) params.set('stock', '1')
  if (state.sort && state.sort !== 'relevance') params.set('sort', state.sort)
  if (page > 1) params.set('page', String(page))
  const query = params.toString()
  return query ? `/listings?${query}` : '/listings'
}
