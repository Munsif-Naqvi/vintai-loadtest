import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildSearchHref, parseListingSearchParams, SEARCH_PAGE_SIZE, type ListingSearchInput } from './search-listings'
import type { ListingSearchItem, ListingSearchResult, SearchInterpretation } from '../types'

// searchListings is mocked so each test controls what the database
// returned (or that it failed); everything above it runs for real.
const mocks = vi.hoisted(() => ({ searchListings: vi.fn(), covers: vi.fn(), push: vi.fn(), redirect: vi.fn(), supplierById: vi.fn() }))
vi.mock('../queries/search-listings', () => ({ searchListings: mocks.searchListings }))
vi.mock('../queries/get-listing-covers-by-ids', () => ({ getListingCoversByIds: mocks.covers }))
vi.mock('@/features/suppliers/queries/search-suppliers', () => ({ getPublicSupplierById: mocks.supplierById }))
vi.mock('../queries/get-available-curated-brands', () => ({ getAvailableCuratedBrands: async () => ({ ok: true, brands: [] }) }))
vi.mock('@/features/live-sessions/queries/get-live-listings', () => ({ getLiveListingIds: async () => new Set<string>() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  redirect: (href: string) => {
    mocks.redirect(href)
    throw new Error('NEXT_REDIRECT')
  },
}))
const listingRatings = vi.hoisted(() => ({ get: vi.fn(async () => new Map()) }))
vi.mock('@/features/reviews/queries/get-reviews', () => ({ getListingRatings: listingRatings.get }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }) }) },
  }),
}))

import { getSearchPageData, SEARCH_FALLBACK_LIMIT } from '../queries/get-search-page-data'
import { ListingSearchBox } from '../components/listing-search-box'
import { SearchFilterChips } from '../components/search-filter-chips'
import ListingsPage from '@/app/listings/page'
import SearchRedirect from '@/app/search/page'

function item(id: string, patch: Partial<ListingSearchItem> = {}): ListingSearchItem {
  return {
    id, title: `Listing ${id}`, brand: 'Levi’s', category: 'Jackets & Coats', price: 100,
    declared_grade: 'A', status: 'Published', available_quantity: 3, pieces_per_bale: 20,
    created_at: '2026-10-01T10:00:00+00:00', supplier_display_name: 'Vault A', match_tier: 3, relevance: 3.9,
    ...patch,
  }
}

const NO_INTERPRETATION = null
const ok = (
  items: ListingSearchItem[],
  total = items.length,
  offset = 0,
  limit = SEARCH_PAGE_SIZE,
  scope: 'direct' | 'alternatives' = 'direct',
  interpretation: SearchInterpretation | null = NO_INTERPRETATION
): ListingSearchResult => ({ ok: true, data: { items, total, limit, offset, scope, interpretation } })
// An empty alternatives response (no near-misses either).
const noAlternatives = () => ok([], 0, 0, SEARCH_PAGE_SIZE, 'alternatives')
const failed: ListingSearchResult = { ok: false, error: 'unavailable' }

// The parsed URL minus `page`, as the page passes it to getSearchPageData.
const input = (raw: Record<string, string>): ListingSearchInput => {
  const parsed: Partial<ReturnType<typeof parseListingSearchParams>> = parseListingSearchParams(raw)
  delete parsed.page
  return parsed as ListingSearchInput
}

const client = {} as never

async function renderListings(raw: Record<string, string>) {
  return renderToStaticMarkup(await ListingsPage({ searchParams: Promise.resolve(raw) }))
}

beforeEach(() => {
  mocks.searchListings.mockReset()
  mocks.covers.mockReset().mockResolvedValue([])
  mocks.push.mockReset()
  mocks.redirect.mockReset()
  mocks.supplierById.mockReset()
})

describe('buildSearchHref: /listings is the one results URL', () => {
  it('omits defaults and writes page only when > 1', () => {
    expect(buildSearchHref({})).toBe('/listings')
    expect(buildSearchHref({ query: 'levis', grade: 'A' })).toBe('/listings?q=levis&grade=A')
    expect(buildSearchHref({ query: 'levis' }, 2)).toBe('/listings?q=levis&page=2')
  })

  it('round-trips every field through the URL parser', () => {
    const state = {
      query: 'denim & co', category: 'Jackets & Coats', grade: 'B', minPrice: 10.5, maxPrice: 400,
      inStockOnly: true, sort: 'price_desc',
    } as const
    const href = buildSearchHref(state, 3)
    const parsed = parseListingSearchParams(Object.fromEntries(new URL(href, 'https://x.test').searchParams))
    expect(parsed).toMatchObject({ ...state, page: 3, offset: 2 * SEARCH_PAGE_SIZE })
  })
})

describe('getSearchPageData', () => {
  it('browsing (no query, no filters) uses the same search function with query null', async () => {
    const page = ok([item('1')], 1)
    mocks.searchListings.mockResolvedValue(page)
    expect(await getSearchPageData(client, input({}))).toEqual({ kind: 'results', page: page.ok && page.data })
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ query: null, sort: 'relevance', offset: 0, limit: SEARCH_PAGE_SIZE })
  })

  it('an empty catalogue is its own state; a failure is never empty', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([]))
    expect(await getSearchPageData(client, input({}))).toEqual({ kind: 'empty_catalogue' })
    mocks.searchListings.mockResolvedValueOnce(failed)
    expect(await getSearchPageData(client, input({}))).toEqual({ kind: 'error' })
  })

  it('filters only, nothing matches: no_filter_matches', async () => {
    mocks.searchListings.mockResolvedValue(ok([]))
    expect(await getSearchPageData(client, input({ grade: 'C' }))).toEqual({ kind: 'no_filter_matches' })
  })

  it('filters exclude otherwise relevant matches: filtered_out, no recommendations fetched', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([item('9')], 4))
    expect(await getSearchPageData(client, input({ q: 'levis', category: 'Shorts' }))).toEqual({ kind: 'filtered_out' })
    expect(mocks.searchListings).toHaveBeenCalledTimes(2)
  })

  it('no relevant matches: the fallback keeps every active filter', async () => {
    const fallback = [item('n1', { category: 'Shorts' })]
    mocks.searchListings
      .mockResolvedValueOnce(ok([])) // direct, with filters
      .mockResolvedValueOnce(ok([])) // direct, without filters: the query matches nothing
      .mockResolvedValueOnce(noAlternatives())
      .mockResolvedValueOnce(ok(fallback))
    const view = await getSearchPageData(client, input({ q: 'zzzz', category: 'Shorts', min: '5', stock: '1' }))
    expect(view).toEqual({ kind: 'no_matches', fallback, filtersActive: true })
    expect(mocks.searchListings.mock.calls[2][1]).toMatchObject({ scope: 'alternatives', category: 'Shorts', minPrice: 5, inStockOnly: true })
    expect(mocks.searchListings.mock.calls[3][1]).toMatchObject({
      query: null, category: 'Shorts', minPrice: 5, inStockOnly: true, sort: 'newest', limit: SEARCH_FALLBACK_LIMIT,
    })
  })
})

describe('/listings page', () => {
  it('browse: renders listings through the existing cards and covers, with no query', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('a1'), item('a2')]))
    mocks.covers.mockResolvedValue([{ listing_id: 'a1', storage_path: 'a1/cover.jpg' }])
    const html = await renderListings({})
    expect(html).toContain('>Listings</h1>')
    expect(html).toContain('href="/listings/a1"')
    expect(html).toContain('https://cdn.test/a1/cover.jpg')
    expect(mocks.covers).toHaveBeenCalledWith(expect.anything(), ['a1', 'a2'])
    expect(html).toContain('Sort: In stock first')
  })

  it('restores the whole search from the URL (refresh / shared link / back-forward)', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('1')]))
    const html = await renderListings({ q: 'levis', category: 'Shorts', grade: 'B', min: '10', max: '200', stock: '1', sort: 'newest', page: '1' })
    expect(mocks.searchListings.mock.calls[0][1]).toEqual({
      query: 'levis', category: 'Shorts', supplierId: null, brand: null, grade: 'B', minPrice: 10, maxPrice: 200,
      inStockOnly: true, sort: 'newest', limit: SEARCH_PAGE_SIZE, offset: 0, scope: 'direct',
    })
    expect(html).toContain('value="levis"') // search box
    expect(html).toContain('>Shorts<') // category chip
    expect(html).toContain('Grade B')
    expect(html).toContain('Sort: Newest')
    expect(html).toMatch(/aria-pressed="true"[^>]*>✓ In stock only/)
    // The search box keeps filters/sort as hidden fields (no-JS submit), never the page.
    expect(html).toContain('<input type="hidden" name="category" value="Shorts"/>')
    expect(html).toContain('<input type="hidden" name="sort" value="newest"/>')
    expect(html).not.toMatch(/name="page"/)
  })

  it('pagination keeps the URL state; filter changes drop the page (reset to page one)', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('1')], 60, 24))
    const html = await renderListings({ q: 'denim', grade: 'A', page: '2' })
    expect(html).toContain('href="/listings?q=denim&amp;grade=A"') // Previous -> page 1
    expect(html).toContain('href="/listings?q=denim&amp;grade=A&amp;page=3"') // Next
    expect(html).toContain('Page 2 of 3')
    // In-stock chip and clear filters: same query, no page.
    expect(html).toContain('href="/listings?q=denim&amp;grade=A&amp;stock=1"')
    expect(html).toContain('href="/listings?q=denim"')
  })

  it('a database failure is a recoverable error, never "no listings"', async () => {
    mocks.searchListings.mockResolvedValue(failed)
    const html = await renderListings({ q: 'levis', page: '2' })
    expect(html).toContain('role="alert"')
    expect(html).toContain('Search isn&#x27;t available right now')
    expect(html).toContain('href="/listings?q=levis&amp;page=2"') // Try again: same URL
    expect(html).not.toMatch(/No listings|Recently added|Nothing published/)
  })

  it('filters exclude real matches: clear no-results state, no recommendations', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([item('9')], 1))
    const html = await renderListings({ q: 'levis', category: 'Shorts' })
    expect(html).toContain('No listings match your filters')
    expect(html).not.toContain('Recently added')
    expect(html).not.toContain('href="/listings/9"')
  })

  it('no relevant matches: a labelled "Recently added" fallback', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(noAlternatives()).mockResolvedValueOnce(ok([item('n1')]))
    const html = await renderListings({ q: 'zzzz' })
    expect(html).toContain('No listings found for “zzzz”')
    expect(html).toContain('Recently added')
    expect(html).toContain('href="/listings/n1"')
  })

  it('no filter matches and empty catalogue are distinct states', async () => {
    mocks.searchListings.mockResolvedValue(ok([]))
    expect(await renderListings({ grade: 'C' })).toContain('No listings match these filters')
    expect(await renderListings({})).toContain('Nothing published yet')
  })

  it('a page past the end links to the last page', async () => {
    mocks.searchListings.mockResolvedValue(ok([], 30, 960))
    const html = await renderListings({ q: 'levis', page: '41' })
    expect(html).toContain('This page is past the end of the results')
    expect(html).toContain('href="/listings?q=levis&amp;page=2"')
  })

  it('invalid URL values fall back to defaults instead of breaking the page', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('1')]))
    await renderListings({ q: 'levis', grade: 'Z', sort: 'drop', page: 'abc', min: '-4' })
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ grade: null, sort: 'relevance', offset: 0, minPrice: null })
  })
})

describe('/search redirects to /listings', () => {
  it('keeps query, filters, sort and page', async () => {
    await expect(SearchRedirect({ searchParams: Promise.resolve({ q: 'levis', grade: 'A', sort: 'newest', page: '2' }) })).rejects.toThrow('NEXT_REDIRECT')
    expect(mocks.redirect).toHaveBeenCalledWith('/listings?q=levis&grade=A&sort=newest&page=2')
  })

  it('a bare /search goes to /listings', async () => {
    await expect(SearchRedirect({ searchParams: Promise.resolve({}) })).rejects.toThrow('NEXT_REDIRECT')
    expect(mocks.redirect).toHaveBeenCalledWith('/listings')
  })
})

describe('ListingSearchBox', () => {
  it('is an accessible combobox and a working GET form to /listings', () => {
    const html = renderToStaticMarkup(<ListingSearchBox />)
    expect(html).toContain('action="/listings"')
    expect(html).toContain('method="get"')
    expect(html).toContain('role="search"')
    expect(html).toMatch(/role="combobox"/)
    expect(html).toMatch(/aria-autocomplete="list"/)
    expect(html).toMatch(/aria-expanded="false"/)
    expect(html).toMatch(/aria-controls="[^"]+-listbox"/)
    expect(html).toMatch(/<label[^>]*>Search listings<\/label>/)
    expect(html).toMatch(/role="listbox"[^>]*hidden=""/) // closed until typing
    expect(html).toContain('role="status"')
    expect(html).toContain('enterKeyHint="search"')
  })

  it('on the homepage it carries no filters; on /listings it keeps them (not the page)', () => {
    expect(renderToStaticMarkup(<ListingSearchBox />)).not.toContain('type="hidden"')
    const html = renderToStaticMarkup(
      <ListingSearchBox
        initialQuery="levis"
        baseState={{ category: 'Shorts', grade: 'A', minPrice: 5, maxPrice: null, inStockOnly: true, sort: 'price_asc' }}
      />
    )
    expect(html).toContain('value="levis"')
    for (const hidden of ['name="category" value="Shorts"', 'name="grade" value="A"', 'name="min" value="5"', 'name="stock" value="1"', 'name="sort" value="price_asc"']) {
      expect(html).toContain(hidden)
    }
    expect(html).not.toContain('name="max"')
    expect(html).not.toContain('name="page"')
  })
})

describe('SearchFilterChips', () => {
  const state = { query: 'levis', category: null, grade: 'A', minPrice: null, maxPrice: 300, inStockOnly: false, sort: 'relevance' } as const

  it('shows each active filter on its chip, scrolls horizontally on mobile', () => {
    const html = renderToStaticMarkup(<SearchFilterChips state={state} />)
    expect(html).toContain('overflow-x-auto')
    expect(html).toContain('Grade A')
    expect(html).toContain('Up to £300.00')
    expect(html).toContain('Sort: Best match')
    expect(html).toContain('href="/listings?q=levis&amp;grade=A&amp;max=300&amp;stock=1"') // in-stock toggle
    expect(html).toContain('href="/listings?q=levis"') // clear filters keeps the query
  })

  it('option links change one filter, keep the rest, and reset the page', () => {
    const category = renderToStaticMarkup(<SearchFilterChips state={state} defaultOpenPanel="category" />)
    expect(category).toContain('href="/listings?q=levis&amp;category=Shorts&amp;grade=A&amp;max=300"')
    const sort = renderToStaticMarkup(<SearchFilterChips state={state} defaultOpenPanel="sort" />)
    expect(sort).toContain('href="/listings?q=levis&amp;grade=A&amp;max=300&amp;sort=price_asc"')
    expect(sort).not.toContain('page=')
    const grade = renderToStaticMarkup(<SearchFilterChips state={state} defaultOpenPanel="grade" />)
    expect(grade).toContain('aria-current="true"')
    expect(grade).toContain('href="/listings?q=levis&amp;max=300"') // "Any grade"
  })

  it('price panel offers compact inputs prefilled from the URL', () => {
    const html = renderToStaticMarkup(<SearchFilterChips state={state} defaultOpenPanel="price" />)
    expect(html).toMatch(/name="max"[^>]*value="300"/)
    expect(html).toContain('Clear price')
  })
})

// ---- Brand-constrained search: direct matches vs alternatives ----

const LEVIS_SWEATERS: SearchInterpretation = {
  brand: 'Levi’s', brandAmbiguous: false, terms: 'sweaters', relaxedTerms: 'sweaters', unmatchedTerms: [],
}
const PUMA_HOODIES: SearchInterpretation = {
  brand: null, brandAmbiguous: false, terms: 'puma hoodies', relaxedTerms: 'hoodies', unmatchedTerms: ['puma'],
}
const alternatives = (items: ListingSearchItem[], interpretation: SearchInterpretation, total = items.length, offset = 0) =>
  ok(items, total, offset, SEARCH_PAGE_SIZE, 'alternatives', interpretation)

describe('getSearchPageData: alternatives', () => {
  it('no direct matches: alternatives with the same filters, sort and page, as their own state', async () => {
    const page = alternatives([item('xmas', { brand: 'Festive Knits' })], LEVIS_SWEATERS, 30, 24)
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(page)
    const view = await getSearchPageData(client, input({ q: "Levi's sweaters", sort: 'price_asc', page: '2' }))
    expect(view).toEqual({ kind: 'alternatives', page: page.ok && page.data, interpretation: LEVIS_SWEATERS })
    // The query is passed as typed; the database normalizes it.
    expect(mocks.searchListings.mock.calls[1][1]).toMatchObject({ scope: 'alternatives', sort: 'price_asc', offset: 24, query: "Levi's sweaters" })
  })

  it('direct matches exist: alternatives are never fetched or mixed in', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([item('nike')]))
    expect((await getSearchPageData(client, input({ q: 'nike hoodies' }))).kind).toBe('results')
    expect(mocks.searchListings).toHaveBeenCalledTimes(1)
  })

  it('filters that remove real direct matches win over alternatives ("no listings match your filters")', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([item('nike')], 1))
    expect(await getSearchPageData(client, input({ q: 'nike hoodies', grade: 'C' }))).toEqual({ kind: 'filtered_out' })
    expect(mocks.searchListings).toHaveBeenCalledTimes(2) // no alternatives call
  })

  it('alternatives respect active filters (they are passed through)', async () => {
    mocks.searchListings
      .mockResolvedValueOnce(ok([])) // direct, filtered
      .mockResolvedValueOnce(ok([])) // direct, unfiltered: nothing
      .mockResolvedValueOnce(alternatives([item('wool', { declared_grade: 'C' })], LEVIS_SWEATERS))
    const view = await getSearchPageData(client, input({ q: "Levi's sweaters", grade: 'C', stock: '1' }))
    expect(view.kind).toBe('alternatives')
    expect(mocks.searchListings.mock.calls[2][1]).toMatchObject({ scope: 'alternatives', grade: 'C', inStockOnly: true })
  })

  it('a failed alternatives lookup falls back to the labelled "Recently added", not an error or a match', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(failed).mockResolvedValueOnce(ok([item('n1')]))
    expect(await getSearchPageData(client, input({ q: 'puma hoodies' }))).toEqual({ kind: 'no_matches', fallback: [item('n1')], filtersActive: false })
  })

  it('alternatives past the last page link back, like results', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(alternatives([], PUMA_HOODIES, 5, 960))
    expect(await getSearchPageData(client, input({ q: 'puma hoodies', page: '41' }))).toEqual({ kind: 'past_end', total: 5, lastPage: 1 })
  })
})

describe('/listings: alternatives are labelled, never shown as matches', () => {
  it("Levi's sweaters: says no Levi's listings match, then a separate group of other brands", async () => {
    mocks.searchListings
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(alternatives([item('xmas', { title: 'Christmas Sweaters Mix', brand: 'Festive Knits' })], LEVIS_SWEATERS))
    const html = await renderListings({ q: "Levi's sweaters" })
    expect(html).toContain('No Levi’s listings match “sweaters”')
    expect(html).toContain('Other listings matching “sweaters”')
    expect(html).toContain('not Levi’s')
    expect(html).toContain('id="search-alternatives-heading"')
    expect(html).toContain('href="/listings/xmas"')
    expect(html).not.toMatch(/listings? for “levis sweaters”/) // never the direct-results count line
    expect(html).not.toContain('Recently added')
  })

  it('Puma hoodies: names the word that matched nothing and what the group matches instead', async () => {
    mocks.searchListings
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(alternatives([item('nike-hoodie', { brand: 'Nike' })], PUMA_HOODIES))
    const html = await renderListings({ q: 'Puma hoodies' })
    expect(html).toContain('No listings found for “Puma hoodies”') // the query as the user typed it
    expect(html).toContain('Nothing matched “puma”')
    expect(html).toContain('Listings matching “hoodies”')
  })

  it('alternatives paginate with the URL state', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(alternatives([item('a')], PUMA_HOODIES, 60, 24))
    const html = await renderListings({ q: 'puma hoodies', page: '2' })
    expect(html).toContain('Page 2 of 3')
    expect(html).toContain('href="/listings?q=puma+hoodies&amp;page=3"')
  })
})

describe('autocomplete and the full page agree', () => {
  it('same database answers -> same classification and the same wording', async () => {
    const { GET } = await import('@/app/api/listings/suggest/route')
    const { describeAlternatives } = await import('../components/search-alternatives-copy')
    const answers = () => {
      mocks.searchListings.mockReset()
      mocks.searchListings
        .mockResolvedValueOnce(ok([]))
        .mockResolvedValueOnce(alternatives([item('nike-hoodie', { brand: 'Nike' })], PUMA_HOODIES))
    }

    answers()
    const suggest = await (await GET(new Request('https://x.test/api/listings/suggest?q=puma%20hoodies'))).json()
    answers()
    const view = await getSearchPageData(client, input({ q: 'puma hoodies' }))

    expect(suggest.scope).toBe('alternatives')
    expect(view.kind).toBe('alternatives')
    expect(describeAlternatives('puma hoodies', suggest.interpretation)).toEqual(
      describeAlternatives('puma hoodies', view.kind === 'alternatives' ? view.interpretation : PUMA_HOODIES)
    )
  })
})

describe('describeAlternatives', () => {
  it('words the three cases without claiming a match', async () => {
    const { describeAlternatives } = await import('../components/search-alternatives-copy')
    expect(describeAlternatives("levi's sweaters", LEVIS_SWEATERS)).toEqual({
      title: 'No Levi’s listings match “sweaters”',
      description: 'These are other brands’ listings, not Levi’s.',
      heading: 'Other listings matching “sweaters”',
    })
    expect(describeAlternatives('puma hoodies', PUMA_HOODIES).heading).toBe('Listings matching “hoodies”')
    expect(describeAlternatives('x y', { ...PUMA_HOODIES, unmatchedTerms: [], relaxedTerms: null }).heading).toBe('Related listings')
  })
})

describe('/listings?supplier= (a supplier profile’s View All)', () => {
  const SUPPLIER = '5eb5c000-0000-4000-8000-000000000001'

  it('filters the search to that supplier, labels the chip with the public name, and keeps it through the search box', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('1')]))
    mocks.supplierById.mockResolvedValue({ ok: true, supplier: { id: SUPPLIER, display_name: 'Denim King', avatar_url: null } })
    const html = await renderListings({ supplier: SUPPLIER, sort: 'newest', category: 'Shorts' })
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ supplierId: SUPPLIER, sort: 'newest', category: 'Shorts' })
    expect(mocks.supplierById).toHaveBeenCalledWith(expect.anything(), SUPPLIER)
    expect(html).toContain('Supplier: Denim King')
    // Removing the chip keeps the other filters and the sort.
    expect(html).toMatch(/<a aria-label="Remove supplier filter: Denim King"[^>]*href="\/listings\?category=Shorts&amp;sort=newest">/)
    expect(html).toContain(`<input type="hidden" name="supplier" value="${SUPPLIER}"/>`)
  })

  it('the filter still applies under a generic label when the supplier can’t be resolved', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('1')]))
    mocks.supplierById.mockResolvedValue({ ok: false })
    const html = await renderListings({ supplier: SUPPLIER })
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ supplierId: SUPPLIER })
    expect(html).toContain('Selected supplier')
  })

  it('without the parameter (or with a malformed one) nothing changes and no supplier lookup runs', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('1')]))
    await renderListings({ q: 'levis', supplier: 'not-an-id' })
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ supplierId: null })
    expect(mocks.supplierById).not.toHaveBeenCalled()
  })
})

describe('/listings card ratings', () => {
  it('reads ratings once for the shown listings and shows ★ average (count) under the price; unrated cards show none', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('a1'), item('a2')]))
    listingRatings.get.mockResolvedValueOnce(new Map([['a1', { average: 4.75, count: 12 }]]))
    const html = await renderListings({ q: 'levis', category: 'Shorts' })
    expect(listingRatings.get).toHaveBeenCalledWith(expect.anything(), ['a1', 'a2'])
    const card = (id: string) => html.slice(html.indexOf(`href="/listings/${id}"`), html.indexOf('</a>', html.indexOf(`href="/listings/${id}"`)))
    expect(card('a1')).toMatch(/★<\/span><span aria-hidden="true"[^>]*>4\.8<\/span><span aria-hidden="true"[^>]*>\(12\)<\/span>/)
    expect(card('a1')).toContain('Rated 4.8 out of 5 from 12 reviews')
    expect(card('a1').indexOf('★')).toBeGreaterThan(card('a1').indexOf('£'))
    expect(card('a2')).not.toContain('★')
  })
})

