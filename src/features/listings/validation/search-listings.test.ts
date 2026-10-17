import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  listingSearchInputSchema,
  normalizeSearchQuery,
  parseListingSearchParams,
  suggestQuerySchema,
  toSuggestInput,
  SEARCH_PAGE_MAX,
  SEARCH_PAGE_SIZE,
  type ListingSearchInput,
} from './search-listings'
import { buildSearchListingsArgs, searchListings } from '../queries/search-listings'

const BASE: ListingSearchInput = {
  query: 'levis',
  category: null,
  supplierId: null,
  brand: null,
  grade: null,
  minPrice: null,
  maxPrice: null,
  inStockOnly: false,
  sort: 'relevance',
  limit: 24,
  offset: 0,
  scope: 'direct',
}

// The database's envelope fields beyond items/total/limit/offset.
const ENVELOPE = {
  scope: 'direct',
  interpretation: { brand: null, brand_ambiguous: false, terms: 'levis', relaxed_terms: null, unmatched_terms: [] },
} as const
const PARSED_INTERPRETATION = { brand: null, brandAmbiguous: false, terms: 'levis', relaxedTerms: null, unmatchedTerms: [] }

const ITEM = {
  id: '5ea4c000-0000-4000-8000-000000000001',
  title: "Levi's 501 Denim Jeans Bale",
  brand: "Levi's",
  category: 'Bottoms & Trousers',
  price: 450,
  declared_grade: 'A',
  status: 'Published',
  available_quantity: 5,
  pieces_per_bale: 50,
  created_at: '2026-10-01T10:00:00+00:00',
  supplier_display_name: 'Vault A',
  match_tier: 3,
  relevance: 4,
}

function supabaseReturning(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(result)
  return { client: { rpc } as never, rpc }
}

describe('normalizeSearchQuery', () => {
  it('trims and collapses whitespace only (matching normalization is the database\'s)', () => {
    expect(normalizeSearchQuery('  tommy \t  hilfiger \n')).toBe('tommy hilfiger')
    expect(normalizeSearchQuery("LEVI'S")).toBe("LEVI'S")
  })
})

describe('listingSearchInputSchema (mirrors search_listings bounds)', () => {
  const valid = (patch: Partial<ListingSearchInput>) => listingSearchInputSchema.safeParse({ ...BASE, ...patch }).success

  it('accepts the defaults and every sort', () => {
    expect(valid({})).toBe(true)
    for (const sort of ['relevance', 'newest', 'price_asc', 'price_desc'] as const) expect(valid({ sort })).toBe(true)
  })

  it('bounds the query at 100 characters, counted as characters not UTF-16 units', () => {
    expect(valid({ query: 'a'.repeat(100) })).toBe(true)
    expect(valid({ query: 'a'.repeat(101) })).toBe(false)
    expect(valid({ query: '\u{1F455}'.repeat(100) })).toBe(true) // 100 emoji = 200 UTF-16 units
    expect(valid({ query: null })).toBe(true)
  })

  it('bounds limit to 1..50 and offset to 0..1000, whole numbers only', () => {
    expect(valid({ limit: 1 })).toBe(true)
    expect(valid({ limit: 50 })).toBe(true)
    expect(valid({ limit: 0 })).toBe(false)
    expect(valid({ limit: 51 })).toBe(false)
    expect(valid({ limit: 2.5 })).toBe(false)
    expect(valid({ offset: 1000 })).toBe(true)
    expect(valid({ offset: 1001 })).toBe(false)
    expect(valid({ offset: -1 })).toBe(false)
  })

  it('accepts only known categories, grades and sorts', () => {
    expect(valid({ category: 'Jackets & Coats' })).toBe(true)
    expect(valid({ category: 'Not A Category' as never })).toBe(false)
    expect(valid({ grade: 'C' })).toBe(true)
    expect(valid({ grade: 'Z' as never })).toBe(false)
    expect(valid({ sort: 'id; drop table' as never })).toBe(false)
  })

  it('bounds prices to 0..10,000,000 with min <= max', () => {
    expect(valid({ minPrice: 0, maxPrice: 10_000_000 })).toBe(true)
    expect(valid({ minPrice: -1 })).toBe(false)
    expect(valid({ maxPrice: 10_000_001 })).toBe(false)
    expect(valid({ minPrice: Number.NaN })).toBe(false)
    expect(valid({ minPrice: 500, maxPrice: 100 })).toBe(false)
    expect(valid({ minPrice: 100, maxPrice: 100 })).toBe(true)
  })
})

describe('parseListingSearchParams (lenient URL parsing)', () => {
  it('defaults: no query, no filters, relevance, page 1', () => {
    expect(parseListingSearchParams({})).toEqual({
      query: null, category: null, supplierId: null, brand: null, grade: null, minPrice: null, maxPrice: null,
      inStockOnly: false, sort: 'relevance', limit: SEARCH_PAGE_SIZE, offset: 0, page: 1, scope: 'direct',
    })
  })

  it('reads every parameter', () => {
    expect(
      parseListingSearchParams({
        q: '  denim   jackets ', category: 'Jackets & Coats', supplier: '5EB5C000-0000-4000-8000-000000000001', grade: 'B',
        min: '100', max: '450.50', stock: '1', sort: 'price_asc', page: '3',
      })
    ).toEqual({
      query: 'denim jackets', category: 'Jackets & Coats', supplierId: '5eb5c000-0000-4000-8000-000000000001', brand: null, grade: 'B', minPrice: 100, maxPrice: 450.5,
      inStockOnly: true, sort: 'price_asc', limit: SEARCH_PAGE_SIZE, offset: 2 * SEARCH_PAGE_SIZE, page: 3, scope: 'direct',
    })
  })

  it('drops invalid values back to their defaults instead of failing', () => {
    const parsed = parseListingSearchParams({
      category: 'Hats', supplier: 'not-a-uuid', grade: 'Z', min: 'abc', max: '-5', stock: 'yes', sort: 'random', page: 'two',
    })
    expect(parsed).toMatchObject({
      category: null, supplierId: null, brand: null, grade: null, minPrice: null, maxPrice: null,
      inStockOnly: false, sort: 'relevance', page: 1, offset: 0,
    })
  })

  it('ignores both prices when min > max', () => {
    expect(parseListingSearchParams({ min: '500', max: '100' })).toMatchObject({ minPrice: null, maxPrice: null })
  })

  it('clamps the page into range so the offset never exceeds the database bound', () => {
    expect(parseListingSearchParams({ page: '0' }).page).toBe(1)
    expect(parseListingSearchParams({ page: '-3' }).page).toBe(1)
    const last = parseListingSearchParams({ page: '999999' })
    expect(last.page).toBe(SEARCH_PAGE_MAX)
    expect(last.offset).toBeLessThanOrEqual(1000)
  })

  it('treats a blank query as no query, and cuts long queries at 100 characters without splitting one', () => {
    expect(parseListingSearchParams({ q: '   ' }).query).toBeNull()
    expect(parseListingSearchParams({ q: 'a'.repeat(150) }).query).toBe('a'.repeat(100))
    const emoji = parseListingSearchParams({ q: '\u{1F455}'.repeat(120) }).query!
    expect(Array.from(emoji)).toHaveLength(100)
    expect(emoji).toBe('\u{1F455}'.repeat(100))
  })

  it('uses the first value when a parameter is repeated', () => {
    expect(parseListingSearchParams({ q: ['levis', 'nike'], sort: ['newest', 'price_asc'] })).toMatchObject({
      query: 'levis', sort: 'newest',
    })
  })

  it('always produces input the strict schema accepts', () => {
    const samples = [
      {}, { q: 'x'.repeat(500) }, { page: '1e9' }, { min: '1e12' }, { min: '5', max: '5' },
      { q: '\u{1F455}'.repeat(300), page: '-1', sort: 'newest', stock: 'true' },
    ]
    for (const sample of samples) {
      expect(listingSearchInputSchema.safeParse(parseListingSearchParams(sample)).success).toBe(true)
    }
  })
})

describe('suggestQuerySchema / toSuggestInput', () => {
  it('requires at least 2 characters after trimming', () => {
    expect(suggestQuerySchema.safeParse('a').success).toBe(false)
    expect(suggestQuerySchema.safeParse('  a  ').success).toBe(false)
    expect(suggestQuerySchema.safeParse('\u{1F455}').success).toBe(false) // one emoji = one character
    expect(suggestQuerySchema.safeParse(' le ').data).toBe('le')
  })

  it('rejects over-long and missing queries', () => {
    expect(suggestQuerySchema.safeParse('a'.repeat(101)).success).toBe(false)
    expect(suggestQuerySchema.safeParse(undefined).success).toBe(false)
    expect(suggestQuerySchema.safeParse(null).success).toBe(false)
  })

  it('builds a 5-result, unfiltered, relevance request', () => {
    const input = toSuggestInput('levis')
    expect(input).toEqual({ ...BASE, limit: 5 })
    expect(listingSearchInputSchema.safeParse(input).success).toBe(true)
  })
})

describe('buildSearchListingsArgs', () => {
  it('maps every field to the exact search_listings argument name', () => {
    expect(
      buildSearchListingsArgs({
        query: 'denim', category: 'Shorts', supplierId: '5eb5c000-0000-4000-8000-000000000001', brand: null, grade: 'A', minPrice: 10, maxPrice: 99.5,
        inStockOnly: true, sort: 'newest', limit: 5, offset: 48, scope: 'alternatives',
      })
    ).toEqual({
      p_query: 'denim', p_category: 'Shorts', p_grade: 'A', p_min_price: 10, p_max_price: 99.5,
      p_in_stock_only: true, p_sort: 'newest', p_limit: 5, p_offset: 48, p_scope: 'alternatives', p_supplier_id: '5eb5c000-0000-4000-8000-000000000001', p_brands: null,
    })
  })

  it('passes absent filters as null so the database defaults apply', () => {
    const args = buildSearchListingsArgs({ ...BASE, query: null })
    expect(args).toMatchObject({ p_query: null, p_category: null, p_grade: null, p_min_price: null, p_max_price: null, p_supplier_id: null })
  })
})

describe('searchListings', () => {
  let consoleError: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    consoleError.mockRestore()
  })

  it('calls search_listings with the mapped arguments and returns the page', async () => {
    const { client, rpc } = supabaseReturning({ data: { items: [ITEM], total: 1, limit: 24, offset: 0, ...ENVELOPE }, error: null })

    const result = await searchListings(client, BASE)

    expect(rpc).toHaveBeenCalledWith('search_listings', buildSearchListingsArgs(BASE))
    expect(result).toEqual({
      ok: true,
      data: { items: [ITEM], total: 1, limit: 24, offset: 0, scope: 'direct', interpretation: PARSED_INTERPRETATION },
    })
  })

  it('zero matches is a success with an empty page, not an error', async () => {
    const { client } = supabaseReturning({ data: { items: [], total: 0, limit: 24, offset: 0, ...ENVELOPE }, error: null })
    expect(await searchListings(client, BASE)).toEqual({
      ok: true,
      data: { items: [], total: 0, limit: 24, offset: 0, scope: 'direct', interpretation: PARSED_INTERPRETATION },
    })
  })

  it('a page past the end keeps the total', async () => {
    const { client } = supabaseReturning({ data: { items: [], total: 7, limit: 24, offset: 48, ...ENVELOPE }, error: null })
    const result = await searchListings(client, { ...BASE, offset: 48 })
    expect(result.ok && result.data.total).toBe(7)
  })

  it('a database error is reported as unavailable, without the database message', async () => {
    const { client } = supabaseReturning({
      data: null,
      error: { code: '42501', message: 'permission denied for table listings', details: null, hint: 'GRANT ...' },
    })

    const result = await searchListings(client, BASE)

    expect(result).toEqual({ ok: false, error: 'unavailable' })
    expect(JSON.stringify(result)).not.toContain('permission denied')
    expect(consoleError).toHaveBeenCalled()
  })

  it('an unexpected response shape is reported as unavailable', async () => {
    for (const data of [
      null,
      [],
      { items: 'nope', total: 0 },
      { items: [{ ...ITEM, status: 'Draft' }], total: 1, limit: 24, offset: 0, ...ENVELOPE },
      { items: [ITEM], total: 1, limit: 24, offset: 0, scope: 'everything', interpretation: null },
      { items: [ITEM], total: 1, limit: 24, offset: 0, scope: 'direct' }, // interpretation missing
    ]) {
      const { client } = supabaseReturning({ data, error: null })
      expect(await searchListings(client, BASE)).toEqual({ ok: false, error: 'unavailable' })
    }
  })

  it('strips any field outside the documented public shape', async () => {
    const leaky = { ...ITEM, supplier_id: 'secret-supplier', description: 'private', search_document: "'levi':1" }
    const { client } = supabaseReturning({ data: { items: [leaky], total: 1, limit: 24, offset: 0, ...ENVELOPE }, error: null })

    const result = await searchListings(client, BASE)

    expect(result.ok).toBe(true)
    const item = result.ok ? result.data.items[0] : null
    expect(Object.keys(item!).sort()).toEqual(Object.keys(ITEM).sort())
  })

  it('invalid input never reaches the database', async () => {
    const { client, rpc } = supabaseReturning({ data: null, error: null })
    for (const patch of [{ limit: 0 }, { limit: 51 }, { offset: 1001 }, { query: 'a'.repeat(101) }, { minPrice: 9, maxPrice: 1 }, { sort: 'bogus' }]) {
      expect(await searchListings(client, { ...BASE, ...patch } as ListingSearchInput)).toEqual({ ok: false, error: 'invalid_input' })
    }
    expect(rpc).not.toHaveBeenCalled()
  })
})
