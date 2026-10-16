import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const mocks = vi.hoisted(() => ({ search: vi.fn(), covers: vi.fn(), profile: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }) }) },
  }),
}))
vi.mock('@/features/auth/server/get-current-user-profile', () => ({ getCurrentUserProfile: mocks.profile }))
vi.mock('../queries/get-listing-covers-by-ids', () => ({ getListingCoversByIds: mocks.covers }))
vi.mock('../queries/search-my-listings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  searchMyListings: mocks.search,
}))

import {
  buildSupplierListingsHref,
  hasActiveSupplierListingFilters,
  parseSupplierListingFilters,
  NO_SUPPLIER_LISTING_FILTERS,
} from './supplier-listing-filters'
import { SupplierListingFilters } from '../components/supplier-listing-filters'
import { containsPattern, quoteFilterValue } from '@/lib/supabase/like-pattern'
import SupplierListingsPage from '@/app/supplier/listings/page'
import type { Listing } from '../types'

// The real query, imported past the module mock above.
const { searchMyListings } = await vi.importActual<typeof import('../queries/search-my-listings')>(
  '../queries/search-my-listings'
)

// A fake Supabase client whose listings query records every chained call
// and resolves to `result`.
function fakeClient(result: { data: unknown; error: unknown }) {
  const calls: [string, ...unknown[]][] = []
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'ilike', 'order']) {
    chain[method] = (...args: unknown[]) => {
      calls.push([method, ...args])
      return chain
    }
  }
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return {
    client: { from: (table: string) => (calls.push(['from', table]), chain) } as never,
    calls,
  }
}

const listing = (id: string, patch: Partial<Listing> = {}): Listing => ({
  id, title: `Listing ${id}`, brand: 'Carhartt', category: 'Jackets & Coats', price: 400,
  available_quantity: 2, pieces_per_bale: 20, declared_grade: 'A', status: 'Published',
  created_at: '2026-10-01T00:00:00Z', ...patch,
})

describe('like-pattern helpers', () => {
  it('containsPattern wraps in % and escapes LIKE wildcards and backslashes', () => {
    expect(containsPattern('denim')).toBe('%denim%')
    expect(containsPattern('50% off_now\\x')).toBe('%50\\% off\\_now\\\\x%')
  })

  it('quoteFilterValue double-quotes and escapes quotes and backslashes', () => {
    expect(quoteFilterValue('a,b(c)')).toBe('"a,b(c)"')
    expect(quoteFilterValue('say "hi" \\')).toBe('"say \\"hi\\" \\\\"')
  })
})

describe('parseSupplierListingFilters', () => {
  it('reads each filter from the URL', () => {
    expect(parseSupplierListingFilters({ status: 'out_of_stock' })).toEqual({ status: 'OutOfStock', category: null, query: null })
    expect(parseSupplierListingFilters({ category: 'Shorts' })).toEqual({ status: null, category: 'Shorts', query: null })
    expect(parseSupplierListingFilters({ q: '  levis   501 ' })).toEqual({ status: null, category: null, query: 'levis 501' })
  })

  it('combines them', () => {
    expect(parseSupplierListingFilters({ status: 'published', category: 'Jackets & Coats', q: 'carhartt' })).toEqual({
      status: 'Published',
      category: 'Jackets & Coats',
      query: 'carhartt',
    })
  })

  it('ignores unknown values instead of failing', () => {
    expect(parseSupplierListingFilters({ status: 'Deleted', category: 'Hats', q: '   ' })).toEqual(NO_SUPPLIER_LISTING_FILTERS)
    expect(parseSupplierListingFilters({ status: ['draft', 'archived'] }).status).toBe('Draft')
  })

  it('caps the search at 100 characters', () => {
    expect(parseSupplierListingFilters({ q: 'x'.repeat(150) }).query).toHaveLength(100)
  })
})

describe('buildSupplierListingsHref', () => {
  it('omits defaults, so no filters is the plain page (the reset target)', () => {
    expect(buildSupplierListingsHref({})).toBe('/supplier/listings')
  })

  it('round-trips every filter through the URL', () => {
    const filters = { status: 'Archived', category: 'Fleeces & Knitwears', query: 'tnf & co' } as const
    const href = buildSupplierListingsHref(filters)
    const parsed = parseSupplierListingFilters(Object.fromEntries(new URL(href, 'https://x.test').searchParams))
    expect(parsed).toEqual(filters)
    expect(hasActiveSupplierListingFilters(parsed)).toBe(true)
    expect(hasActiveSupplierListingFilters(NO_SUPPLIER_LISTING_FILTERS)).toBe(false)
  })
})

describe('searchMyListings', () => {
  it('always scopes to the supplier, newest first, with no other filter by default', async () => {
    const { client, calls } = fakeClient({ data: [listing('1')], error: null })
    const result = await searchMyListings(client, 'supplier-1', NO_SUPPLIER_LISTING_FILTERS)
    expect(result).toEqual({ ok: true, listings: [listing('1')] })
    expect(calls).toContainEqual(['from', 'listings'])
    expect(calls.filter(([method]) => method === 'eq')).toEqual([['eq', 'supplier_id', 'supplier-1']])
    expect(calls).not.toContainEqual(expect.arrayContaining(['ilike']))
    expect(calls.at(-1)).toEqual(['order', 'created_at', { ascending: false }])
  })

  it('applies status, category and title search individually', async () => {
    let { client, calls } = fakeClient({ data: [], error: null })
    await searchMyListings(client, 's', { ...NO_SUPPLIER_LISTING_FILTERS, status: 'Draft' })
    expect(calls).toContainEqual(['eq', 'status', 'Draft'])
    ;({ client, calls } = fakeClient({ data: [], error: null }))
    await searchMyListings(client, 's', { ...NO_SUPPLIER_LISTING_FILTERS, category: 'Shorts' })
    expect(calls).toContainEqual(['eq', 'category', 'Shorts'])
    ;({ client, calls } = fakeClient({ data: [], error: null }))
    await searchMyListings(client, 's', { ...NO_SUPPLIER_LISTING_FILTERS, query: '100%' })
    expect(calls).toContainEqual(['ilike', 'title', '%100\\%%'])
  })

  it('combines status, category and search, still scoped to the supplier', async () => {
    const { client, calls } = fakeClient({ data: [], error: null })
    await searchMyListings(client, 'supplier-9', { status: 'Published', category: 'Jackets & Coats', query: 'carhartt' })
    expect(calls).toEqual(
      expect.arrayContaining([
        ['eq', 'supplier_id', 'supplier-9'],
        ['eq', 'status', 'Published'],
        ['eq', 'category', 'Jackets & Coats'],
        ['ilike', 'title', '%carhartt%'],
      ])
    )
  })

  it('a failed query is ok:false, never an empty list', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'boom' } })
    expect(await searchMyListings(client, 's', NO_SUPPLIER_LISTING_FILTERS)).toEqual({ ok: false })
  })
})

describe('SupplierListingFilters', () => {
  const render = (filters = NO_SUPPLIER_LISTING_FILTERS) => renderToStaticMarkup(<SupplierListingFilters filters={filters} />)

  it('offers All plus every status, with All active by default and no reset link', () => {
    const html = render()
    for (const label of ['All', 'Draft', 'Published', 'Out of Stock', 'Archived']) expect(html).toContain(`>${label}</a>`)
    expect(html).toMatch(/aria-current="true"[^>]*>All</)
    expect(html).not.toContain('Clear filters')
  })

  it('status links keep the category and search; the form keeps the status', () => {
    const html = render({ status: 'Published', category: 'Shorts', query: 'denim' })
    expect(html).toContain('href="/supplier/listings?status=draft&amp;category=Shorts&amp;q=denim"')
    expect(html).toContain('href="/supplier/listings?category=Shorts&amp;q=denim"') // All
    expect(html).toContain('<input type="hidden" name="status" value="published"/>')
    expect(html).toContain('value="denim"')
    expect(html).toMatch(/aria-current="true"[^>]*>Published</)
  })

  it('category dropdown lists the supported categories', () => {
    const html = render({ ...NO_SUPPLIER_LISTING_FILTERS, category: 'Shorts' })
    expect(html).toContain('<option value="">All categories</option>')
    expect(html).toContain('<option value="Sweatshirts &amp; Hoodies">')
    expect(html).toContain('<option value="Shorts" selected="">')
  })

  it('shows a reset link to the unfiltered page when any filter is active', () => {
    expect(render({ ...NO_SUPPLIER_LISTING_FILTERS, query: 'x' })).toContain('href="/supplier/listings"')
    expect(render({ ...NO_SUPPLIER_LISTING_FILTERS, query: 'x' })).toContain('Clear filters')
  })
})

describe('/supplier/listings page', () => {
  beforeEach(() => {
    mocks.search.mockReset()
    mocks.covers.mockReset().mockResolvedValue([])
    mocks.profile.mockReset().mockResolvedValue({ id: 'supplier-1', role: 'supplier' })
  })

  const render = async (params: Record<string, string>) =>
    renderToStaticMarkup(await SupplierListingsPage({ searchParams: Promise.resolve(params) }))

  it("queries only the signed-in supplier's listings, with the URL's filters", async () => {
    mocks.search.mockResolvedValue({ ok: true, listings: [listing('a', { title: 'Carhartt jackets' })] })
    const html = await render({ status: 'published', category: 'Jackets & Coats', q: 'carhartt' })
    expect(mocks.search).toHaveBeenCalledWith(expect.anything(), 'supplier-1', {
      status: 'Published',
      category: 'Jackets & Coats',
      query: 'carhartt',
    })
    expect(html).toContain('Carhartt jackets')
    expect(html).toContain('1 listing matches your filters')
  })

  it('keeps listing actions (edit link, status badge) on each row', async () => {
    mocks.search.mockResolvedValue({ ok: true, listings: [listing('a')] })
    const html = await render({})
    expect(html).toContain('href="/supplier/listings/a/edit"')
    expect(html).toContain('Published')
  })

  it('no filters and no listings: the original "No listings yet" state', async () => {
    mocks.search.mockResolvedValue({ ok: true, listings: [] })
    const html = await render({})
    expect(html).toContain('No listings yet')
    expect(html).not.toContain('No listings match these filters')
  })

  it('filters with no matches: a filtered empty state with a reset link', async () => {
    mocks.search.mockResolvedValue({ ok: true, listings: [] })
    const html = await render({ status: 'archived', q: 'zzz' })
    expect(html).toContain('No listings match these filters')
    expect(html).not.toContain('No listings yet')
    expect(html).toContain('href="/supplier/listings"')
  })

  it('a failed query throws to the error boundary instead of showing an empty state', async () => {
    mocks.search.mockResolvedValue({ ok: false })
    await expect(render({ status: 'draft' })).rejects.toThrow('Your listings could not be loaded.')
  })
})
