import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ListingSearchInput } from './search-listings'
import type { ListingSearchItem, ListingSearchResult, PublicListing, SimilarListingItem } from '../types'

// Listing discovery: the Live page's listings, the listing page's "More
// from this supplier" and "Similar items", and /listings?similar_to=.
// The database is mocked at the query boundary (searchListings, the
// similar_listings RPC, covers, live state); everything above runs for real.
const mocks = vi.hoisted(() => ({
  searchListings: vi.fn(),
  rpc: vi.fn(),
  covers: vi.fn(),
  listingWithSupplier: vi.fn(),
  media: vi.fn(),
  profile: vi.fn(),
  liveSessions: vi.fn(),
  upcomingSessions: vi.fn(),
  fetchLiveSessions: vi.fn(),
  liveIdsForSessions: vi.fn(),
  liveIds: vi.fn(),
  liveByListing: vi.fn(),
  notFound: vi.fn(),
  supplierById: vi.fn(),
  listingReviews: vi.fn(),
  supplierReviews: vi.fn(),
  listingRatings: vi.fn(),
}))
vi.mock('../queries/search-listings', () => ({ searchListings: mocks.searchListings }))
vi.mock('../queries/get-listing-covers-by-ids', () => ({ getListingCoversByIds: mocks.covers }))
vi.mock('../queries/get-available-curated-brands', () => ({ getAvailableCuratedBrands: async () => ({ ok: true, brands: [] }) }))
vi.mock('../queries/get-listing-media', () => ({ getListingMedia: mocks.media }))
vi.mock('../queries/get-published-listing-by-id', () => ({
  getPublishedListingWithSupplier: mocks.listingWithSupplier,
  getPublishedListingById: vi.fn(),
}))
vi.mock('@/features/reviews/queries/get-reviews', () => ({
  getListingReviews: mocks.listingReviews,
  getSupplierReviews: mocks.supplierReviews,
  getListingRatings: mocks.listingRatings,
}))
vi.mock('@/features/suppliers/queries/search-suppliers', () => ({ getPublicSupplierById: mocks.supplierById }))
vi.mock('@/features/auth/server/get-current-user-profile', () => ({ getCurrentUserProfile: mocks.profile }))
vi.mock('@/features/live-sessions/queries/get-public-live-sessions', () => ({
  getPublicLiveSessions: mocks.liveSessions,
  getPublicUpcomingLiveSessions: mocks.upcomingSessions,
  // /live reads the result-shaped versions (through the shared cache):
  // unless a test sets fetchLiveSessions, they return the list mocks.
  fetchPublicLiveSessions: async (...args: unknown[]) =>
    (await mocks.fetchLiveSessions(...args)) ?? { ok: true, sessions: await mocks.liveSessions() },
  fetchPublicUpcomingLiveSessions: async () => ({ ok: true, sessions: await mocks.upcomingSessions() }),
}))
vi.mock('@/features/live-sessions/queries/get-live-sessions-with-presenting', () => ({
  getLiveSessionsWithPresenting: async (_: unknown, sessions: { id: string; title: string; availability: string }[]) =>
    sessions.map((session) => ({ ...session, presenting: null })),
}))
vi.mock('@/features/live-sessions/queries/get-live-listings', () => ({
  getLiveListingIdsForSessions: mocks.liveIdsForSessions,
  getLiveListingIds: mocks.liveIds,
  getLiveSessionsByListing: mocks.liveByListing,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: () => {
    mocks.notFound()
    throw new Error('NEXT_NOT_FOUND')
  },
}))
// The browsing pages read public data through the shared cache's
// sign-in-free client (lib/cache/public-cache.ts); give it the same fake.
vi.mock('@/lib/cache/public-cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/cache/public-cache')>()),
  publicSupabase: () => ({ rpc: mocks.rpc }),
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: mocks.rpc,
    storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }) }) },
  }),
}))

import { buildSimilarHref, parseSimilarModeParams, LISTING_PAGE_SECTION_LIMIT } from './similar-listings'
import { getSimilarListings } from '../queries/get-similar-listings'
import { getSimilarPageData } from '../queries/get-similar-page-data'
import { getMoreFromSupplier } from '../queries/get-more-from-supplier'
import { getLivePageListings, LIVE_PAGE_LISTINGS_LIMIT } from '../queries/get-live-page-listings'
import { RelatedListings } from '../components/related-listings'
import ListingsPage from '@/app/listings/page'
import ListingDetailPage from '@/app/listings/[id]/page'
import LiveSessionsDiscoveryPage from '@/app/live/(discovery)/page'

const { getLiveSessionsByListing } = await vi.importActual<
  typeof import('@/features/live-sessions/queries/get-live-listings')
>('@/features/live-sessions/queries/get-live-listings')

const REF_ID = '11111111-1111-4111-8111-000000000001'
const SUPPLIER_ID = 'aaaaaaaa-0000-4000-8000-0000000000a1'
const uuid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`

function item(id: string, patch: Partial<ListingSearchItem> = {}): ListingSearchItem {
  return {
    id, title: `Listing ${id}`, brand: 'Carhartt', category: 'Jackets & Coats', price: 400,
    declared_grade: 'A', status: 'Published', available_quantity: 3, pieces_per_bale: 20,
    created_at: '2026-10-01T10:00:00+00:00', supplier_display_name: 'Northgate Vintage', match_tier: 0, relevance: 0,
    ...patch,
  }
}

function similarItem(id: string, patch: Partial<SimilarListingItem> = {}): SimilarListingItem {
  const rest: Partial<ListingSearchItem> = item(id)
  delete rest.match_tier
  delete rest.relevance
  return { ...(rest as Omit<ListingSearchItem, 'match_tier' | 'relevance'>), similarity: 6.5, supplier_display_name: 'Leeds Rag Co', ...patch }
}

const searchOk = (items: ListingSearchItem[], limit = 24): ListingSearchResult => ({
  ok: true,
  data: { items, total: items.length, limit, offset: 0, scope: 'direct', interpretation: null },
})

// The similar_listings() jsonb payload.
const rpcPage = (items: SimilarListingItem[], { total = items.length, limit = 4, offset = 0, reference = true } = {}) => ({
  data: {
    reference: reference ? { id: REF_ID, title: 'Carhartt Detroit jackets' } : null,
    total,
    limit,
    offset,
    items,
  },
  error: null,
})

const reference: PublicListing = {
  id: REF_ID, title: 'Carhartt Detroit jackets', description: 'Duck canvas work jackets', brand: 'Carhartt',
  category: 'Jackets & Coats', pieces_per_bale: 20, price: 400, available_quantity: 3, declared_grade: 'A',
  status: 'Published', created_at: '2026-10-01T10:00:00+00:00', supplier_display_name: 'Northgate Vintage',
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset()
  mocks.covers.mockResolvedValue([])
  mocks.media.mockResolvedValue([])
  mocks.profile.mockResolvedValue(null)
  mocks.liveSessions.mockResolvedValue([])
  mocks.upcomingSessions.mockResolvedValue([])
  mocks.liveIdsForSessions.mockResolvedValue(new Set())
  mocks.liveIds.mockResolvedValue(new Set())
  mocks.liveByListing.mockResolvedValue(new Map())
  mocks.listingWithSupplier.mockResolvedValue({ listing: reference, supplierId: SUPPLIER_ID })
  mocks.supplierById.mockResolvedValue({ ok: true, supplier: { id: SUPPLIER_ID, display_name: 'Northgate Vintage', avatar_url: null } })
  mocks.listingReviews.mockResolvedValue({ ok: true, summary: { ratingCount: 0, ratingAverage: null, writtenCount: 0, reviews: [] } })
  mocks.listingRatings.mockResolvedValue(new Map())
})

describe('similar_to URL parameter', () => {
  it('is absent on normal /listings URLs', () => {
    expect(parseSimilarModeParams({})).toBeNull()
    expect(parseSimilarModeParams({ q: 'carhartt', supplier: SUPPLIER_ID })).toBeNull()
  })

  it('reads a listing id (lowercased) and the page', () => {
    expect(parseSimilarModeParams({ similar_to: REF_ID.toUpperCase(), page: '3' })).toEqual({
      listingId: REF_ID, page: 3, limit: 24, offset: 48, ignoredParams: [],
    })
  })

  it('a malformed id stays in similarity mode with no listing (never plain browsing)', () => {
    for (const value of ['', 'abc', '1; drop table listings', `${REF_ID}x`]) {
      expect(parseSimilarModeParams({ similar_to: value })).toMatchObject({ listingId: null })
    }
  })

  it('clamps the page like search does', () => {
    expect(parseSimilarModeParams({ similar_to: REF_ID, page: '-4' })?.page).toBe(1)
    expect(parseSimilarModeParams({ similar_to: REF_ID, page: '9999' })?.offset).toBeLessThanOrEqual(1000)
  })

  it('lists the search parameters it ignores', () => {
    expect(
      parseSimilarModeParams({ similar_to: REF_ID, q: 'denim', category: 'Shorts', sort: 'newest', stock: '' })?.ignoredParams
    ).toEqual(['q', 'category', 'sort'])
  })

  it('builds the View All href, with page only past one', () => {
    expect(buildSimilarHref(REF_ID)).toBe(`/listings?similar_to=${REF_ID}`)
    expect(buildSimilarHref(REF_ID, 2)).toBe(`/listings?similar_to=${REF_ID}&page=2`)
    expect(parseSimilarModeParams(Object.fromEntries(new URL(buildSimilarHref(REF_ID, 2), 'https://x.test').searchParams))).toMatchObject({
      listingId: REF_ID,
      page: 2,
    })
  })
})

describe('getSimilarListings', () => {
  const client = { rpc: mocks.rpc } as never

  it('calls similar_listings once with the id and bounds', async () => {
    mocks.rpc.mockResolvedValue(rpcPage([similarItem(uuid(2))]))
    const result = await getSimilarListings(client, REF_ID, { limit: 4 })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc).toHaveBeenCalledWith('similar_listings', { p_listing_id: REF_ID, p_limit: 4, p_offset: 0 })
    expect(result).toMatchObject({ ok: true, data: { reference: { id: REF_ID }, total: 1 } })
  })

  it('a malformed id is "no reference" without calling the database', async () => {
    expect(await getSimilarListings(client, 'not-a-uuid', { limit: 4 })).toEqual({
      ok: true,
      data: { reference: null, items: [], total: 0, limit: 4, offset: 0 },
    })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('refuses out-of-range bounds before the database', async () => {
    expect(await getSimilarListings(client, REF_ID, { limit: 0 })).toEqual({ ok: false, error: 'invalid_input' })
    expect(await getSimilarListings(client, REF_ID, { limit: 51 })).toEqual({ ok: false, error: 'invalid_input' })
    expect(await getSimilarListings(client, REF_ID, { limit: 4, offset: 1001 })).toEqual({ ok: false, error: 'invalid_input' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('a database error or unexpected shape is an error, never "no similar items"', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '57014', message: 'timeout' } })
    expect(await getSimilarListings(client, REF_ID, { limit: 4 })).toEqual({ ok: false, error: 'unavailable' })
    mocks.rpc.mockResolvedValueOnce({ data: { items: 'nope' }, error: null })
    expect(await getSimilarListings(client, REF_ID, { limit: 4 })).toEqual({ ok: false, error: 'unavailable' })
  })

  it('never returns the reference itself, nor a Draft or Archived row', async () => {
    mocks.rpc.mockResolvedValue(
      rpcPage([
        similarItem(REF_ID),
        similarItem(uuid(2)),
        { ...similarItem(uuid(3)), status: 'Draft' } as unknown as SimilarListingItem,
      ])
    )
    // A Draft row is not a valid response at all: the whole page is refused.
    expect(await getSimilarListings(client, REF_ID, { limit: 4 })).toEqual({ ok: false, error: 'unavailable' })

    mocks.rpc.mockResolvedValue(rpcPage([similarItem(REF_ID), similarItem(uuid(2))]))
    const result = await getSimilarListings(client, REF_ID, { limit: 4 })
    expect(result.ok && result.data.items.map((row) => row.id)).toEqual([uuid(2)])
  })

  it('strips fields the function might add (no private data leaves the module)', async () => {
    mocks.rpc.mockResolvedValue(rpcPage([{ ...similarItem(uuid(2)), supplier_id: SUPPLIER_ID } as SimilarListingItem]))
    const result = await getSimilarListings(client, REF_ID, { limit: 4 })
    expect(result.ok && Object.keys(result.data.items[0])).not.toContain('supplier_id')
  })
})

describe('getSimilarPageData', () => {
  const client = { rpc: mocks.rpc } as never
  const params = (patch = {}) => ({ listingId: REF_ID, page: 1, limit: 24, offset: 0, ignoredParams: [], ...patch })

  it('results, keeping the database order', async () => {
    mocks.rpc.mockResolvedValue(rpcPage([similarItem(uuid(3)), similarItem(uuid(2))], { limit: 24 }))
    const view = await getSimilarPageData(client, params())
    expect(view.kind).toBe('results')
    expect(view.kind === 'results' && view.page.items.map((row) => row.id)).toEqual([uuid(3), uuid(2)])
  })

  it('an unknown, deleted or non-public reference is unavailable (no fallback search)', async () => {
    mocks.rpc.mockResolvedValue(rpcPage([], { reference: false }))
    expect(await getSimilarPageData(client, params())).toEqual({ kind: 'unavailable_reference' })
    expect(await getSimilarPageData(client, params({ listingId: null }))).toEqual({ kind: 'unavailable_reference' })
    expect(mocks.searchListings).not.toHaveBeenCalled()
  })

  it('no results, past the end, and errors are distinct', async () => {
    mocks.rpc.mockResolvedValueOnce(rpcPage([], { total: 0 }))
    expect((await getSimilarPageData(client, params())).kind).toBe('no_results')
    mocks.rpc.mockResolvedValueOnce(rpcPage([], { total: 30, limit: 24, offset: 48 }))
    expect(await getSimilarPageData(client, params({ page: 3, offset: 48 }))).toMatchObject({ kind: 'past_end', total: 30, lastPage: 2 })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: 'x', message: 'boom' } })
    expect((await getSimilarPageData(client, params())).kind).toBe('error')
  })
})

describe('getMoreFromSupplier', () => {
  const client = {} as never

  it("asks search_listings for the supplier's public listings, one extra to allow for the current one", async () => {
    mocks.searchListings.mockResolvedValue(searchOk([]))
    await getMoreFromSupplier(client, { supplierId: SUPPLIER_ID, excludeListingId: REF_ID, limit: 4 })
    const [, input] = mocks.searchListings.mock.calls[0] as [unknown, ListingSearchInput]
    expect(input).toEqual({
      query: null, category: null, supplierId: SUPPLIER_ID, brand: null, grade: null, minPrice: null, maxPrice: null,
      inStockOnly: false, sort: 'relevance', limit: 5, offset: 0, scope: 'direct',
    })
  })

  it('excludes the current listing and returns at most four', async () => {
    mocks.searchListings.mockResolvedValue(searchOk([item(uuid(2)), item(REF_ID), item(uuid(3)), item(uuid(4)), item(uuid(5))]))
    const result = await getMoreFromSupplier(client, { supplierId: SUPPLIER_ID, excludeListingId: REF_ID, limit: 4 })
    expect(result.ok && result.listings.map((row) => row.id)).toEqual([uuid(2), uuid(3), uuid(4), uuid(5)])

    mocks.searchListings.mockResolvedValue(searchOk([item(uuid(2)), item(uuid(3)), item(uuid(4)), item(uuid(5)), item(uuid(6))]))
    const full = await getMoreFromSupplier(client, { supplierId: SUPPLIER_ID, excludeListingId: REF_ID, limit: 4 })
    expect(full.ok && full.listings).toHaveLength(4)
  })

  it('fewer than four is fine; a failure is ok:false', async () => {
    mocks.searchListings.mockResolvedValue(searchOk([item(REF_ID), item(uuid(2))]))
    const result = await getMoreFromSupplier(client, { supplierId: SUPPLIER_ID, excludeListingId: REF_ID, limit: 4 })
    expect(result.ok && result.listings.map((row) => row.id)).toEqual([uuid(2)])
    mocks.searchListings.mockResolvedValue({ ok: false, error: 'unavailable' })
    expect(await getMoreFromSupplier(client, { supplierId: SUPPLIER_ID, excludeListingId: REF_ID, limit: 4 })).toEqual({ ok: false })
  })
})

describe('RelatedListings', () => {
  const render = (patch: Partial<Parameters<typeof RelatedListings>[0]> = {}) =>
    renderToStaticMarkup(
      <RelatedListings
        listingId={REF_ID}
        supplier={{ id: SUPPLIER_ID, displayName: 'Northgate Vintage' }}
        moreFromSupplier={[item(uuid(2), { title: 'Supplier jackets' })]}
        similar={[similarItem(uuid(3), { title: 'Similar jackets' })]}
        coverUrlByListingId={new Map()}
        {...patch}
      />
    )

  it('"More from" the supplier first, then "Similar items", each with its View All', () => {
    const html = render()
    expect(html.indexOf('More from Northgate Vintage')).toBeLessThan(html.indexOf('Similar items'))
    expect(html).toContain(`href="/listings?supplier=${SUPPLIER_ID}"`)
    expect(html).toContain('View All from Northgate Vintage')
    expect(html).toContain(`href="/listings?similar_to=${REF_ID}"`)
    expect(html).toContain('View All Similar Items')
    expect(html).toContain('Supplier jackets')
    expect(html).toContain('Similar jackets')
  })

  it('hides an empty section, and renders nothing when both are empty', () => {
    expect(render({ moreFromSupplier: [] })).not.toContain('More from')
    expect(render({ similar: [] })).not.toContain('Similar items')
    expect(render({ moreFromSupplier: [], similar: [] })).toBe('')
  })

  it('caps each section at four cards', () => {
    const many = Array.from({ length: 6 }, (_, index) => item(uuid(10 + index), { title: `Many ${index}` }))
    const html = render({ moreFromSupplier: many, similar: [] })
    expect(html.match(/Many \d/g)?.length).toBe(LISTING_PAGE_SECTION_LIMIT)
  })

  it('a supplier with no public name still gets a working section', () => {
    const html = render({ supplier: { id: SUPPLIER_ID, displayName: null } })
    expect(html).toContain('More from this supplier')
    expect(html).toContain('View All from this supplier')
  })
})

describe('/listings/[id] page', () => {
  const renderPage = async (id = REF_ID) =>
    renderToStaticMarkup(await ListingDetailPage({ params: Promise.resolve({ id }) }))

  it('shows this listing’s own reviews (listing ratings only), never supplier reviews', async () => {
    mocks.searchListings.mockResolvedValue(searchOk([]))
    mocks.rpc.mockResolvedValue(rpcPage([]))
    mocks.listingReviews.mockResolvedValue({
      ok: true,
      summary: {
        ratingCount: 3, ratingAverage: 14 / 3, writtenCount: 1,
        reviews: [{ id: 'r1', rating: 5, body: 'As described.', created_at: '2026-10-18T10:00:00Z', reviewer_initial: 'J', verified_purchase: true }],
      },
    })
    const html = await renderPage()
    expect(mocks.listingReviews).toHaveBeenCalledWith(expect.anything(), REF_ID)
    expect(mocks.supplierReviews).not.toHaveBeenCalled()
    expect(html).toContain('>Listing reviews</h2>')
    expect(html).not.toContain('Supplier reviews')
    expect(html).toContain('>4.7</span>') // 4.666... shown to one decimal
    expect(html).toContain('3 ratings from verified purchases of this listing')
    expect(html).toContain('As described.')
    expect(html).toContain('Carhartt Detroit jackets') // the listing itself is unchanged
  })

  it('no listing reviews: "No reviews yet", never 0.0', async () => {
    mocks.searchListings.mockResolvedValue(searchOk([]))
    mocks.rpc.mockResolvedValue(rpcPage([]))
    const html = await renderPage()
    expect(html).toContain('No reviews yet.')
    expect(html).not.toMatch(/>0\.0</)
  })

  it('shows the listing, then both sections, from one batched cover lookup', async () => {
    mocks.searchListings.mockResolvedValue(searchOk([item(REF_ID), item(uuid(2), { title: 'Supplier jackets' })]))
    mocks.rpc.mockResolvedValue(rpcPage([similarItem(uuid(3), { title: 'Similar jackets' }), similarItem(uuid(2))]))
    const html = await renderPage()

    expect(html).toContain('Carhartt Detroit jackets')
    expect(html).toContain('More from Northgate Vintage')
    expect(html).toContain('Supplier jackets')
    expect(html).toContain('Similar jackets')
    expect(mocks.rpc).toHaveBeenCalledWith('similar_listings', { p_listing_id: REF_ID, p_limit: 4, p_offset: 0 })
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ supplierId: SUPPLIER_ID })
    expect(mocks.covers).toHaveBeenCalledTimes(1)
    expect(mocks.covers.mock.calls[0][1]).toEqual([uuid(2), uuid(3)]) // deduplicated
    expect(mocks.liveByListing).toHaveBeenCalledTimes(1) // one live-state read for banner and flags
  })

  it('hides both sections when there is nothing to show or their queries fail', async () => {
    mocks.searchListings.mockResolvedValue({ ok: false, error: 'unavailable' })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'x', message: 'boom' } })
    const html = await renderPage()
    expect(html).toContain('Carhartt Detroit jackets')
    expect(html).not.toContain('More from')
    expect(html).not.toContain('Similar items')
  })

  it('Draft, Archived and missing listings still 404, with no recommendations fetched', async () => {
    mocks.listingWithSupplier.mockResolvedValue(null)
    await expect(renderPage()).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.searchListings).not.toHaveBeenCalled()
  })

  it('"Sold by" links the supplier name to their public profile', async () => {
    mocks.searchListings.mockResolvedValue(searchOk([]))
    mocks.rpc.mockResolvedValue(rpcPage([]))
    const html = await renderPage()
    expect(mocks.supplierById).toHaveBeenCalledWith(expect.anything(), SUPPLIER_ID)
    expect(html).toMatch(new RegExp(`Sold by <a [^>]*href="/suppliers/${SUPPLIER_ID}"[^>]*>Northgate Vintage</a>`))
    expect(html).toMatch(/Sold by <a [^>]*class="[^"]*focus-visible:ring-3/)
  })

  it('"Sold by" stays plain text when the supplier has no public profile or the lookup fails', async () => {
    mocks.searchListings.mockResolvedValue(searchOk([]))
    mocks.rpc.mockResolvedValue(rpcPage([]))
    for (const lookup of [{ ok: true, supplier: null }, { ok: false }]) {
      mocks.supplierById.mockResolvedValue(lookup)
      const html = await renderPage()
      expect(html).toContain('Sold by <span class="text-foreground font-semibold">Northgate Vintage</span>')
      expect(html).not.toContain('href="/suppliers/')
    }
  })

  it('flags live cards and shows the live banner from the same read', async () => {
    mocks.liveByListing.mockResolvedValue(new Map([[REF_ID, { id: 's1', title: 'Friday drop' }], [uuid(3), { id: 's1', title: 'Friday drop' }]]))
    mocks.searchListings.mockResolvedValue(searchOk([]))
    mocks.rpc.mockResolvedValue(rpcPage([similarItem(uuid(3))]))
    const html = await renderPage()
    expect(html).toContain('Friday drop')
    expect(html).toContain('Live now')
  })
})

describe('browse listing cards', () => {
  it('stay one link to the listing; the supplier name is plain text, never a profile link', async () => {
    mocks.searchListings.mockResolvedValue(searchOk([item(uuid(2), { title: 'Plain result', supplier_display_name: 'Northgate Vintage' })]))
    const html = renderToStaticMarkup(await ListingsPage({ searchParams: Promise.resolve({}) }))
    expect(html).toContain('Northgate Vintage')
    expect(html).not.toContain('href="/suppliers/')
    const card = html.slice(html.indexOf(`href="/listings/${uuid(2)}"`))
    expect(card.slice(0, card.indexOf('</a>'))).not.toContain('<a ')
  })
})

describe('/listings?similar_to= (similarity mode)', () => {
  const renderListings = async (raw: Record<string, string>) =>
    renderToStaticMarkup(await ListingsPage({ searchParams: Promise.resolve(raw) }))

  it('shows the ranked results under a heading naming the reference, without search filters', async () => {
    mocks.rpc.mockResolvedValue(rpcPage([similarItem(uuid(3), { title: 'Wrangler denim jackets' })], { limit: 24 }))
    const html = await renderListings({ similar_to: REF_ID })
    expect(html).toContain('Similar items')
    expect(html).toContain('“Carhartt Detroit jackets”')
    expect(html).toContain(`href="/listings/${REF_ID}"`)
    expect(html).toContain('Wrangler denim jackets')
    expect(html).toContain('1 similar listing')
    expect(html).not.toContain('aria-label="Filters and sorting"') // no search filter chips in this mode
    expect(mocks.rpc).toHaveBeenCalledWith('similar_listings', { p_listing_id: REF_ID, p_limit: 24, p_offset: 0 })
    expect(mocks.searchListings).not.toHaveBeenCalled()
  })

  it('paginates with links that keep similar_to', async () => {
    mocks.rpc.mockResolvedValue(rpcPage(Array.from({ length: 24 }, (_, index) => similarItem(uuid(100 + index))), { total: 60, limit: 24, offset: 24 }))
    const html = await renderListings({ similar_to: REF_ID, page: '2' })
    expect(mocks.rpc).toHaveBeenCalledWith('similar_listings', { p_listing_id: REF_ID, p_limit: 24, p_offset: 24 })
    expect(html).toContain('Page 2 of 3')
    expect(html).toContain(`href="/listings?similar_to=${REF_ID}"`) // previous = page 1
    expect(html).toContain(`href="/listings?similar_to=${REF_ID}&amp;page=3"`)
  })

  it('an invalid or unavailable reference says so, and never falls back to keyword search', async () => {
    let html = await renderListings({ similar_to: 'garbage', q: 'jackets' })
    expect(html).toContain('This listing isn&#x27;t available')
    expect(mocks.rpc).not.toHaveBeenCalled()

    mocks.rpc.mockResolvedValue(rpcPage([], { reference: false }))
    html = await renderListings({ similar_to: REF_ID })
    expect(html).toContain('This listing isn&#x27;t available')
    expect(mocks.searchListings).not.toHaveBeenCalled()
  })

  it('no matches and errors are distinct states', async () => {
    mocks.rpc.mockResolvedValue(rpcPage([], { total: 0 }))
    expect(await renderListings({ similar_to: REF_ID })).toContain('No similar items yet')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'x', message: 'boom' } })
    const html = await renderListings({ similar_to: REF_ID })
    expect(html).toContain('Similar items aren&#x27;t available right now')
    expect(html).toContain('role="alert"')
  })

  it('ignores search filters explicitly and links to them as a normal search', async () => {
    mocks.rpc.mockResolvedValue(rpcPage([similarItem(uuid(3))], { limit: 24 }))
    const html = await renderListings({ similar_to: REF_ID, q: 'denim', grade: 'B' })
    expect(html).toContain('don&#x27;t apply to similar items')
    expect(html).toContain('href="/listings?q=denim&amp;grade=B"')
    expect(mocks.rpc).toHaveBeenCalledWith('similar_listings', { p_listing_id: REF_ID, p_limit: 24, p_offset: 0 })
  })

  it('normal /listings is unchanged: search_listings only, no similarity call', async () => {
    mocks.searchListings.mockResolvedValue(searchOk([item(uuid(2), { title: 'Plain result' })]))
    const html = await renderListings({ q: 'carhartt', supplier: SUPPLIER_ID })
    expect(html).toContain('Plain result')
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ query: 'carhartt', supplierId: SUPPLIER_ID })
  })
})

describe('/live page listings', () => {
  const renderLive = async () => renderToStaticMarkup(await LiveSessionsDiscoveryPage())
  const six = Array.from({ length: LIVE_PAGE_LISTINGS_LIMIT }, (_, index) => item(uuid(20 + index), { title: `Live page ${index}` }))

  it('asks for a bounded browse of six public listings, in /listings order', async () => {
    mocks.searchListings.mockResolvedValue(searchOk(six, 6))
    await getLivePageListings({} as never)
    expect(mocks.searchListings.mock.calls[0][1]).toEqual({
      query: null, category: null, supplierId: null, brand: null, grade: null, minPrice: null, maxPrice: null,
      inStockOnly: false, sort: 'relevance', limit: 6, offset: 0, scope: 'direct',
    })
  })

  it('shows the listings and a View All to /listings with no live or scheduled sessions', async () => {
    mocks.searchListings.mockResolvedValue(searchOk(six, 6))
    const html = await renderLive()
    expect(html).toContain('No one is live right now')
    expect(html).toContain('Browse Listings')
    expect(html.match(/Live page \d/g)?.length).toBe(6)
    expect(html).toMatch(/href="\/listings"[^>]*>View All Listings</)
    expect(mocks.covers.mock.calls[0][1]).toEqual(six.map((row) => row.id)) // covers only for shown cards
  })

  it('still shows them alongside live sessions, flagging live listings', async () => {
    const sessions = [{ id: 's1', title: 'Friday drop', availability: 'live' }]
    mocks.liveSessions.mockResolvedValue(sessions)
    mocks.liveIdsForSessions.mockResolvedValue(new Set([uuid(20)]))
    mocks.searchListings.mockResolvedValue(searchOk(six, 6))
    const html = await renderLive()
    expect(html).toContain('Friday drop')
    expect(html.match(/Live page \d/g)?.length).toBe(6)
    expect(html).toContain('Live now')
  })

  it('a failed query is an error message, not an empty catalogue', async () => {
    mocks.searchListings.mockResolvedValue({ ok: false, error: 'unavailable' })
    const html = await renderLive()
    expect(html).toContain('Listings couldn&#x27;t be loaded right now')
    expect(html).toContain('role="alert"')
    expect(html).not.toContain('Nothing published yet')
  })

  it('an empty catalogue keeps the existing empty state', async () => {
    mocks.searchListings.mockResolvedValue(searchOk([], 6))
    const html = await renderLive()
    expect(html).toContain('Nothing published yet')
    expect(html).not.toContain('View All Listings')
  })
})

describe('getLiveSessionsByListing', () => {
  function fakeClient(rows: { listing_id: string; live_session_id: string }[] | null) {
    const calls: unknown[][] = []
    const chain: Record<string, unknown> = {}
    for (const method of ['select', 'in', 'is']) {
      chain[method] = (...args: unknown[]) => (calls.push([method, ...args]), chain)
    }
    chain.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: rows ? null : { message: 'boom' } }).then(resolve)
    return { client: { from: (table: string) => (calls.push(['from', table]), chain) } as never, calls }
  }

  it('maps each live-presented listing to its session, from one presentations read', async () => {
    mocks.fetchLiveSessions.mockResolvedValue({
      ok: true,
      sessions: [
        { id: 's1', title: 'Friday drop', availability: 'live' },
        { id: 's2', title: 'Starting soon', availability: 'starting_soon' },
      ],
    })
    const { client, calls } = fakeClient([{ listing_id: REF_ID, live_session_id: 's1' }])
    const byListing = await getLiveSessionsByListing(client)
    expect(byListing).toEqual(new Map([[REF_ID, { id: 's1', title: 'Friday drop' }]]))
    expect(calls).toContainEqual(['in', 'live_session_id', ['s1']]) // only sessions actually live
    expect(calls.filter(([method]) => method === 'from')).toHaveLength(1)
  })

  it('nothing live, or any failure, is an empty map', async () => {
    mocks.fetchLiveSessions.mockResolvedValue({ ok: false })
    expect((await getLiveSessionsByListing(fakeClient([]).client)).size).toBe(0)
    mocks.fetchLiveSessions.mockResolvedValue({ ok: true, sessions: [{ id: 's1', title: 'x', availability: 'live' }] })
    expect((await getLiveSessionsByListing(fakeClient(null).client)).size).toBe(0)
  })
})
