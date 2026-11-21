import { z } from 'zod'
import { LISTING_CATEGORIES, LISTING_GRADES } from './create-listing'
import { getCuratedBrand } from '../data/curated-brands'

// Input rules for listing search. Bounds mirror public.search_listings(),
// which enforces them too; validating here keeps bad requests off the DB.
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

// 'direct': matches the whole query. 'alternatives': near-misses, requested
// only when there are no direct matches. Not in the URL.
export const SEARCH_SCOPES = ['direct', 'alternatives'] as const
export type SearchScope = (typeof SEARCH_SCOPES)[number]

// Matching normalization lives in the DB's search_normalize() so it can't
// drift from the stored search columns.
export function normalizeSearchQuery(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

const price = z.number().finite().min(0).max(SEARCH_PRICE_MAX)

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SUPPLIER_ID_PATTERN = UUID_PATTERN

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

export function isSupplierId(value: string | null | undefined): value is string {
  return isUuid(value)
}

// Code points, like Postgres char_length() (an emoji is 2 UTF-16 units).
function characterCount(value: string): number {
  return Array.from(value).length
}

// Exactly what search_listings() accepts.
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

// Lenient: the URL is user-editable, so invalid or unknown params fall back
// to defaults rather than failing the page (min > max drops both; page is
// clamped to 1..SEARCH_PAGE_MAX). Always satisfies listingSearchInputSchema.
export function parseListingSearchParams(raw: RawSearchParams): ListingSearchInput & { page: number } {
  // Cut by code point, never mid-character.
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

// Inverse of parseListingSearchParams(). Defaults are omitted so one state
// has one URL; omitting `page` is what resets pagination.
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
