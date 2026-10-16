import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  buildSearchHref,
  parseListingSearchParams,
  SEARCH_PAGE_SIZE,
  type ListingSearchInput,
} from './search-listings'
import type { ListingSearchItem, ListingSearchResult } from '../types'

// searchListings is mocked so each test controls exactly what the database
// returned (or that it failed); everything above it runs for real.
const mocks = vi.hoisted(() => ({ searchListings: vi.fn(), covers: vi.fn() }))
vi.mock('../queries/search-listings', () => ({ searchListings: mocks.searchListings }))
vi.mock('../queries/get-listing-covers-by-ids', () => ({ getListingCoversByIds: mocks.covers }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }) }) },
  }),
}))

import { getSearchPageData, SEARCH_FALLBACK_LIMIT } from '../queries/get-search-page-data'
import SearchPage from '@/app/search/page'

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

beforeEach(() => {
  mocks.searchListings.mockReset()
  mocks.covers.mockReset().mockResolvedValue([])
})

describe('buildSearchHref (URL state)', () => {
  it('omits defaults, so one state has one URL', () => {
    expect(buildSearchHref({})).toBe('/search')
    expect(buildSearchHref({ query: null, sort: 'relevance', inStockOnly: false })).toBe('/search')
    expect(buildSearchHref({ query: 'levis' }, 1)).toBe('/search?q=levis')
  })

  it('round-trips every field through parseListingSearchParams, with encoding', () => {
    const state = {
      query: 'denim & co', category: 'Jackets & Coats', grade: 'B', minPrice: 10.5, maxPrice: 400,
      inStockOnly: true, sort: 'price_desc',
    } as const
    const href = buildSearchHref(state, 3)
    expect(href).toContain('category=Jackets+%26+Coats')
    const parsed = parseListingSearchParams(Object.fromEntries(new URL(href, 'https://x.test').searchParams))
    expect(parsed).toMatchObject({ ...state, page: 3, offset: 2 * SEARCH_PAGE_SIZE })
  })

  it('writes page only when > 1; a link without a page is page one', () => {
    expect(buildSearchHref({ query: 'x' }, 2)).toBe('/search?q=x&page=2')
    expect(buildSearchHref({ query: 'x' }, 1)).toBe('/search?q=x')
  })
})

describe('getSearchPageData', () => {
  it('no query and no filters: prompt, without calling the database', async () => {
    expect(await getSearchPageData(client, input({}))).toEqual({ kind: 'prompt' })
    expect(mocks.searchListings).not.toHaveBeenCalled()
  })

  it('database failure is an error state, never an empty state', async () => {
    mocks.searchListings.mockResolvedValue(failed)
    expect(await getSearchPageData(client, input({ q: 'levis' }))).toEqual({ kind: 'error' })
    expect(await getSearchPageData(client, input({ category: 'Shorts' }))).toEqual({ kind: 'error' })
  })

  it('results pass the current page through unchanged', async () => {
    const page = ok([item('1'), item('2')], 30, 24)
    mocks.searchListings.mockResolvedValue(page)
    expect(await getSearchPageData(client, input({ q: 'levis', page: '2' }))).toEqual({ kind: 'results', page: page.ok && page.data })
    expect(mocks.searchListings).toHaveBeenCalledTimes(1)
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ query: 'levis', offset: SEARCH_PAGE_SIZE })
  })

  it('a page past the end of real matches says so, with the last page', async () => {
    mocks.searchListings.mockResolvedValue(ok([], 30, 960))
    expect(await getSearchPageData(client, input({ q: 'levis', page: '41' }))).toEqual({ kind: 'past_end', total: 30, lastPage: 2 })
  })

  it('no query, filters only, nothing matches: no_filter_matches and no fallback', async () => {
    mocks.searchListings.mockResolvedValue(ok([]))
    expect(await getSearchPageData(client, input({ grade: 'C' }))).toEqual({ kind: 'no_filter_matches' })
    expect(mocks.searchListings).toHaveBeenCalledTimes(1)
  })

  it('filters exclude otherwise relevant matches: filtered_out, and no recommendations are fetched', async () => {
    mocks.searchListings
      .mockResolvedValueOnce(ok([])) // with filters
      .mockResolvedValueOnce(ok([item('9')], 4)) // same query, no filters
    expect(await getSearchPageData(client, input({ q: 'levis', category: 'Shorts', stock: '1' }))).toEqual({ kind: 'filtered_out' })
    expect(mocks.searchListings).toHaveBeenCalledTimes(2)
    expect(mocks.searchListings.mock.calls[1][1]).toMatchObject({
      query: 'levis', category: null, grade: null, minPrice: null, maxPrice: null, inStockOnly: false,
    })
  })

  it('no relevant matches, no filters: recently added fallback (newest, unfiltered, 8)', async () => {
    const fallback = [item('n1'), item('n2')]
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok(fallback))
    expect(await getSearchPageData(client, input({ q: 'zzzz' }))).toEqual({ kind: 'no_matches', fallback, filtersActive: false })
    expect(mocks.searchListings).toHaveBeenCalledTimes(2)
    expect(mocks.searchListings.mock.calls[1][1]).toMatchObject({ query: null, sort: 'newest', limit: SEARCH_FALLBACK_LIMIT, offset: 0 })
  })

  it('no relevant matches even without filters: the fallback keeps every active filter', async () => {
    const fallback = [item('n1', { category: 'Shorts', declared_grade: 'B' })]
    mocks.searchListings
      .mockResolvedValueOnce(ok([])) // filtered
      .mockResolvedValueOnce(ok([])) // unfiltered: query has no matches at all
      .mockResolvedValueOnce(ok(fallback))
    const view = await getSearchPageData(client, input({ q: 'zzzz', category: 'Shorts', grade: 'B', min: '5', max: '50', stock: '1' }))
    expect(view).toEqual({ kind: 'no_matches', fallback, filtersActive: true })
    expect(mocks.searchListings.mock.calls[2][1]).toMatchObject({
      query: null, category: 'Shorts', grade: 'B', minPrice: 5, maxPrice: 50, inStockOnly: true, sort: 'newest',
    })
  })

  it('if the unfiltered check fails, claims neither case and recommends nothing', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(failed)
    expect(await getSearchPageData(client, input({ q: 'levis', grade: 'A' }))).toEqual({ kind: 'no_matches', fallback: [], filtersActive: true })
    expect(mocks.searchListings).toHaveBeenCalledTimes(2)
  })

  it('a failed fallback just means no recommendations', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(failed)
    expect(await getSearchPageData(client, input({ q: 'zzzz' }))).toEqual({ kind: 'no_matches', fallback: [], filtersActive: false })
  })
})

async function renderPage(raw: Record<string, string>) {
  return renderToStaticMarkup(await SearchPage({ searchParams: Promise.resolve(raw) }))
}

describe('/search page', () => {
  it('reflects the URL in the form, so refresh and sharing keep the search', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('1')]))
    const html = await renderPage({ q: 'levis', category: 'Jackets & Coats', grade: 'B', min: '10', max: '200', stock: '1', sort: 'newest', page: '1' })
    expect(html).toContain('name="q"')
    expect(html).toContain('value="levis"')
    expect(html).toMatch(/<option value="Jackets &amp; Coats" selected="">/)
    expect(html).toMatch(/<option value="B" selected="">/)
    expect(html).toMatch(/<option value="newest" selected="">/)
    expect(html).toMatch(/name="min"[^>]*value="10"/)
    expect(html).toMatch(/name="max"[^>]*value="200"/)
    expect(html).toMatch(/name="stock"[^>]*checked=""/)
    expect(html).toContain('action="/search"')
    expect(html).toContain('method="get"')
  })

  it('the form never carries the page, so changing query/filters/sort starts on page one', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('1')], 60, 24))
    const html = await renderPage({ q: 'levis', page: '2' })
    expect(html).not.toMatch(/name="page"/)
    expect(html).toContain('href="/search?q=levis"') // Previous -> page 1 (no page param)
    expect(html).toContain('href="/search?q=levis&amp;page=3"') // Next
    expect(html).toContain('Page 2 of 3')
  })

  it('pagination and clear-filters links keep the rest of the URL state', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('1')], 30))
    const html = await renderPage({ q: 'denim', grade: 'A', sort: 'price_asc' })
    expect(html).toContain('href="/search?q=denim&amp;grade=A&amp;sort=price_asc&amp;page=2"')
    expect(html).toContain('href="/search?q=denim&amp;sort=price_asc"') // Clear filters keeps query + sort
  })

  it('results render through the listing card with covers for shown items only', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('a1'), item('a2')]))
    mocks.covers.mockResolvedValue([{ listing_id: 'a1', storage_path: 'a1/cover.jpg' }])
    const html = await renderPage({ q: 'levis' })
    expect(mocks.covers).toHaveBeenCalledWith(expect.anything(), ['a1', 'a2'])
    expect(html).toContain('href="/listings/a1"')
    expect(html).toContain('https://cdn.test/a1/cover.jpg')
    expect(html).toContain('2 listings for “levis”')
  })

  it('a database failure shows a recoverable error, not an empty or no-listings message', async () => {
    mocks.searchListings.mockResolvedValue(failed)
    const html = await renderPage({ q: 'levis', page: '2' })
    expect(html).toContain('role="alert"')
    expect(html).toContain('Search isn&#x27;t available right now')
    expect(html).toContain('href="/search?q=levis&amp;page=2"') // Try again: same URL
    expect(html).not.toMatch(/No listings|Recently added|Nothing published/)
  })

  it('filters exclude real matches: clear no-results state, no recommendations', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([item('9')], 1))
    const html = await renderPage({ q: 'levis', category: 'Shorts' })
    expect(html).toContain('No listings match your filters')
    expect(html).toContain('Clear filters')
    expect(html).not.toContain('Recently added')
    expect(html).not.toContain('href="/listings/9"')
  })

  it('no relevant matches: labelled "Recently added" fallback, distinct from results', async () => {
    mocks.searchListings.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([item('n1')]))
    const html = await renderPage({ q: 'zzzz' })
    expect(html).toContain('No listings found for “zzzz”')
    expect(html).toContain('Recently added')
    expect(html).toContain('Not matches for “zzzz”')
    expect(html).toContain('href="/listings/n1"')
  })

  it('prompt when there is nothing to search for yet', async () => {
    const html = await renderPage({})
    expect(html).toContain('Search VintAI listings')
    expect(mocks.searchListings).not.toHaveBeenCalled()
  })

  it('a page past the end links back to the last page', async () => {
    mocks.searchListings.mockResolvedValue(ok([], 30, 960))
    const html = await renderPage({ q: 'levis', page: '41' })
    expect(html).toContain('This page is past the end of the results')
    expect(html).toContain('href="/search?q=levis&amp;page=2"')
  })

  it('invalid URL values fall back to defaults instead of breaking the page', async () => {
    mocks.searchListings.mockResolvedValue(ok([item('1')]))
    const html = await renderPage({ q: 'levis', grade: 'Z', sort: 'drop', page: 'abc', min: '-4' })
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ grade: null, sort: 'relevance', offset: 0, minPrice: null })
    expect(html).toContain('href="/listings/1"')
  })
})
