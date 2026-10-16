import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildSearchHref, parseListingSearchParams, SEARCH_PAGE_SIZE, type ListingSearchInput } from './search-listings'
import type { ListingSearchItem, ListingSearchResult } from '../types'

// searchListings is mocked so each test controls what the database
// returned (or that it failed); everything above it runs for real.
const mocks = vi.hoisted(() => ({ searchListings: vi.fn(), covers: vi.fn(), push: vi.fn(), redirect: vi.fn() }))
vi.mock('../queries/search-listings', () => ({ searchListings: mocks.searchListings }))
vi.mock('../queries/get-listing-covers-by-ids', () => ({ getListingCoversByIds: mocks.covers }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  redirect: (href: string) => {
    mocks.redirect(href)
    throw new Error('NEXT_REDIRECT')
  },
}))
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

const ok = (items: ListingSearchItem[], total = items.length, offset = 0, limit = SEARCH_PAGE_SIZE): ListingSearchResult =>
  ({ ok: true, data: { items, total, limit, offset } })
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
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok(fallback))
    const view = await getSearchPageData(client, input({ q: 'zzzz', category: 'Shorts', min: '5', stock: '1' }))
    expect(view).toEqual({ kind: 'no_matches', fallback, filtersActive: true })
    expect(mocks.searchListings.mock.calls[2][1]).toMatchObject({
      query: null, category: 'Shorts', minPrice: 5, inStockOnly: true, sort: 'newest', limit: SEARCH_FALLBACK_LIMIT,
    })
  })
})

describe('/listings page', () => {
  it('browse: renders listings through the existing cards and covers, with no query', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('a1'), item('a2')]))
    mocks.covers.mockResolvedValue([{ listing_id: 'a1', storage_path: 'a1/cover.jpg' }])
    const html = await renderListings({})
    expect(html).toContain('<h1 class="text-xl font-bold">Listings</h1>')
    expect(html).toContain('href="/listings/a1"')
    expect(html).toContain('https://cdn.test/a1/cover.jpg')
    expect(mocks.covers).toHaveBeenCalledWith(expect.anything(), ['a1', 'a2'])
    expect(html).toContain('Sort: In stock first')
  })

  it('restores the whole search from the URL (refresh / shared link / back-forward)', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('1')]))
    const html = await renderListings({ q: 'levis', category: 'Shorts', grade: 'B', min: '10', max: '200', stock: '1', sort: 'newest', page: '1' })
    expect(mocks.searchListings.mock.calls[0][1]).toEqual({
      query: 'levis', category: 'Shorts', grade: 'B', minPrice: 10, maxPrice: 200,
      inStockOnly: true, sort: 'newest', limit: SEARCH_PAGE_SIZE, offset: 0,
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
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([item('n1')]))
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
