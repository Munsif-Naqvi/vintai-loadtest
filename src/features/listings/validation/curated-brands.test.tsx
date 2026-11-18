import { describe, it, expect, vi, beforeEach } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ListingSearchItem, ListingSearchResult } from '../types'

// Curated brand discovery: the registry, the brand filter's URL state and
// RPC arguments, the availability query, the homepage carousel, the
// /listings brand filter, and the listing form's brand selector.
// Matching itself happens in the database (search_normalize, exact match
// on search_brand_compact) and is checked by
// supabase/verification/curated_brands.sql.
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  searchListings: vi.fn(),
  covers: vi.fn(),
  listingSections: vi.fn(),
  live: vi.fn(),
  upcoming: vi.fn(),
  createClient: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  redirect: () => {
    throw new Error('NEXT_REDIRECT')
  },
}))
// The browsing pages read public data through the shared cache's
// sign-in-free client (lib/cache/public-cache.ts); give it the same fake.
vi.mock('@/lib/cache/public-cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/cache/public-cache')>()),
  publicSupabase: () => ({ rpc: mocks.rpc }),
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('@/features/auth/server/get-current-user-profile', () => ({ getCurrentUserProfile: async () => ({ id: 'user-1' }) }))
vi.mock('../queries/search-listings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  searchListings: mocks.searchListings,
}))
vi.mock('../queries/get-homepage-listing-sections', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getHomepageListingSections: mocks.listingSections,
}))
vi.mock('../queries/get-listing-covers-by-ids', () => ({ getListingCoversByIds: mocks.covers }))
vi.mock('@/features/suppliers/queries/search-suppliers', () => ({ getPublicSupplierById: async () => null }))
vi.mock('@/features/live-sessions/queries/get-live-listings', () => ({
  getLiveListingIdsForSessions: async () => new Set<string>(),
  getLiveListingIds: async () => new Set<string>(),
}))
vi.mock('@/features/live-sessions/queries/get-live-sessions-with-presenting', () => ({
  getLiveSessionsWithPresenting: async () => [],
}))
vi.mock('@/features/live-sessions/queries/get-public-live-sessions', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchPublicLiveSessions: mocks.live,
  fetchPublicUpcomingLiveSessions: mocks.upcoming,
}))

import { CURATED_BRANDS, MIXED_BRAND, UNBRANDED_BRAND, brandMatchNames, getCuratedBrand } from '../data/curated-brands'
import {
  buildSearchHref,
  hasActiveSearchFilters,
  parseListingSearchParams,
  SEARCH_PAGE_SIZE,
  type ListingSearchInput,
} from './search-listings'
import { buildSearchListingsArgs } from '../queries/search-listings'
import { getAvailableCuratedBrands } from '../queries/get-available-curated-brands'
import { initialBrandSelection, resolveBrandInput } from './listing-brand'
import { BrandCarousel } from '../components/brand-carousel'
import { ListingBrandField } from '../components/listing-brand-field'
import { SearchFilterChips } from '../components/search-filter-chips'
import { createListing } from '../actions/create-listing'
import { updateListing } from '../actions/update-listing'
import HomePage from '@/app/(marketplace)/page'
import ListingsPage from '@/app/listings/page'

// search_normalize() + spaces removed, as search_brand_compact stores it
// (lower-case, apostrophes dropped, other non-alphanumerics removed).
// Only used to check the registry for collisions.
const brandKey = (value: string) =>
  value
    .toLowerCase()
    .replace(/['`´‘’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')

const levis = getCuratedBrand('levis')!
const nike = getCuratedBrand('nike')!

const storage = { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }) }) }

function item(id: string, patch: Partial<ListingSearchItem> = {}): ListingSearchItem {
  return {
    id, title: `Listing ${id}`, brand: "Levi's", category: 'Bottoms & Trousers', price: 100,
    declared_grade: 'A', status: 'Published', available_quantity: 3, pieces_per_bale: 20,
    created_at: '2026-10-01T10:00:00+00:00', supplier_display_name: 'Vault A', match_tier: 0, relevance: 0,
    ...patch,
  }
}
const searchOk = (items: ListingSearchItem[], total = items.length, offset = 0): ListingSearchResult => ({
  ok: true,
  data: { items, total, limit: SEARCH_PAGE_SIZE, offset, scope: 'direct', interpretation: null },
})

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset()
  mocks.createClient.mockResolvedValue({ rpc: mocks.rpc, storage })
  mocks.covers.mockResolvedValue([])
  mocks.listingSections.mockResolvedValue({ newArrivals: null, categories: [], failedCategories: [] })
  mocks.live.mockResolvedValue({ ok: true, sessions: [] })
  mocks.upcoming.mockResolvedValue({ ok: true, sessions: [] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('curated brand registry', () => {
  it('the six candidate brands, plus Tommy Hilfiger', () => {
    expect(CURATED_BRANDS.map((brand) => brand.name)).toEqual([
      'Carhartt', "Levi's", 'Nike', 'Adidas', 'Ralph Lauren', 'Tommy Hilfiger', 'Wrangler',
    ])
  })

  it('slugs are unique, URL-safe and lower-case', () => {
    const slugs = CURATED_BRANDS.map((brand) => brand.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  it('no name or alias resolves to two brands, and Mixed / Unbranded belong to none', () => {
    const owner = new Map<string, string>()
    for (const brand of CURATED_BRANDS) {
      for (const name of brandMatchNames(brand)) {
        const key = brandKey(name)
        expect(key, `${name} normalizes to nothing`).not.toBe('')
        const previous = owner.get(key)
        expect(previous === undefined || previous === brand.slug, `${name} also belongs to ${previous}`).toBe(true)
        owner.set(key, brand.slug)
      }
    }
    for (const value of [MIXED_BRAND, UNBRANDED_BRAND, 'Various', '-', '', 'Polo']) {
      expect(owner.has(brandKey(value)), value).toBe(false)
    }
  })

  it("the examples resolve to Levi's by normalization alone", () => {
    for (const value of ["Levi's", 'Levis', 'LEVI’S']) expect(brandKey(value)).toBe(brandKey(levis.name))
  })

  it('logos are local files that exist, never remote URLs', () => {
    for (const brand of CURATED_BRANDS) {
      if (!brand.logo) continue
      expect(brand.logo.src).toMatch(/^\/brands\/[a-z0-9-]+\.(svg|png)$/)
      expect(existsSync(join(process.cwd(), 'public', brand.logo.src)), brand.logo.src).toBe(true)
    }
  })
})

describe('brand filter URL state', () => {
  it('reads ?brand= as a curated slug (case-insensitive) and ignores unknown values', () => {
    expect(parseListingSearchParams({ brand: 'levis' }).brand).toBe('levis')
    expect(parseListingSearchParams({ brand: ' LEVIS ' }).brand).toBe('levis')
    expect(parseListingSearchParams({ brand: "Levi's" }).brand).toBeNull()
    expect(parseListingSearchParams({ brand: 'mixed' }).brand).toBeNull()
    expect(parseListingSearchParams({}).brand).toBeNull()
  })

  it('round-trips with the other filters and pagination; counts as a filter', () => {
    const href = buildSearchHref({ brand: 'levis', category: 'Shorts', inStockOnly: true, sort: 'newest' }, 2)
    expect(href).toBe('/listings?category=Shorts&brand=levis&stock=1&sort=newest&page=2')
    const parsed = parseListingSearchParams(Object.fromEntries(new URL(href, 'https://x.test').searchParams))
    expect(parsed).toMatchObject({ brand: 'levis', category: 'Shorts', inStockOnly: true, sort: 'newest', page: 2 })
    expect(hasActiveSearchFilters(parsed)).toBe(true)
    expect(buildSearchHref({ brand: 'nike' })).toBe('/listings?brand=nike')
  })

  it("sends the brand's canonical name and aliases to search_listings, or null", () => {
    const input = { ...parseListingSearchParams({ brand: 'levis' }) } as ListingSearchInput
    expect(buildSearchListingsArgs(input).p_brands).toEqual(["Levi's", 'Levi', 'Levi Strauss', 'Levi Strauss & Co.'])
    expect(buildSearchListingsArgs({ ...input, brand: null }).p_brands).toBeNull()
  })
})

describe('getAvailableCuratedBrands', () => {
  const client = { rpc: mocks.rpc } as never

  it('asks once, with every active brand name, and keeps registry order', async () => {
    mocks.rpc.mockResolvedValue({ data: ['Nike', 'Levi Strauss & Co.'], error: null })
    const result = await getAvailableCuratedBrands(client)
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc).toHaveBeenCalledWith('curated_brand_availability', {
      p_brands: CURATED_BRANDS.filter((brand) => brand.active).flatMap(brandMatchNames),
    })
    // Levi's qualifies through an alias alone; registry order (Levi's before Nike).
    expect(result.ok && result.brands.map((brand) => brand.slug)).toEqual(['levis', 'nike'])
  })

  it('no qualifying brand is an empty list; a failure or bad shape is ok:false', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [], error: null })
    expect(await getAvailableCuratedBrands(client)).toEqual({ ok: true, brands: [] })
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: 'x', message: 'boom' } })
    expect(await getAvailableCuratedBrands(client)).toEqual({ ok: false })
    mocks.rpc.mockResolvedValueOnce({ data: [{ brand: 'Nike' }], error: null })
    expect(await getAvailableCuratedBrands(client)).toEqual({ ok: false })
  })
})

describe('homepage brand carousel', () => {
  const renderHome = async () => renderToStaticMarkup(await HomePage())

  it('shows only brands with public listings, each linking to its brand filter', async () => {
    mocks.rpc.mockResolvedValue({ data: ['Nike', "Levi's"], error: null })
    const html = await renderHome()
    expect(html).toContain('Shop by brand')
    expect(html).toContain('href="/listings?brand=levis"')
    expect(html).toContain('href="/listings?brand=nike"')
    expect(html).not.toContain('brand=carhartt')
    expect(html).not.toContain('brand=wrangler')
    expect(html).toContain('src="/brands/nike.svg"')
    // The old text chips are gone.
    expect(html).not.toContain('Brands on VintAI')
  })

  it('a brand disappears when it has no public listings left; none qualifying leaves no section', async () => {
    mocks.rpc.mockResolvedValue({ data: ["Levi's"], error: null })
    expect(await renderHome()).not.toContain('brand=nike')
    mocks.rpc.mockResolvedValue({ data: [], error: null })
    const html = await renderHome()
    expect(html).not.toContain('Shop by brand')
    expect(html).not.toContain('?brand=')
  })

  it('a failed lookup hides the section and the rest of the page still renders', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'x', message: 'boom' } })
    const html = await renderHome()
    expect(html).not.toContain('Shop by brand')
    expect(html).toContain('Find stock')
  })
})

describe('BrandCarousel', () => {
  const render = () =>
    renderToStaticMarkup(
      <BrandCarousel
        title="Shop by brand"
        brands={[
          { slug: 'nike', name: 'Nike', logo: nike.logo, href: '/listings?brand=nike' },
          { slug: 'wrangler', name: 'Wrangler', logo: null, href: '/listings?brand=wrangler' },
        ]}
      />
    )

  it('one labelled, scrollable list of links with the brand names as accessible text', () => {
    const html = render()
    expect(html).toMatch(/<section aria-labelledby="([^"]+)-heading"/)
    expect(html).toMatch(/<ul id="[^"]+-row"[^>]*aria-labelledby="[^"]+-heading"[^>]*overflow-x-auto/)
    expect(html).toMatch(/<a [^>]*href="\/listings\?brand=nike"[^>]*>.*Nike<\/span><\/a>/)
    expect(html).toContain('focus-visible:ring-3')
  })

  it('a logo is decorative and contained; a brand without a logo shows its name as a wordmark', () => {
    const html = render()
    expect(html).toMatch(/<img src="\/brands\/nike.svg" width="24" height="9.2" alt="" class="[^"]*object-contain/)
    expect(html).toMatch(/href="\/listings\?brand=wrangler"[^>]*><span[^>]*uppercase[^>]*>Wrangler<\/span>/)
  })
})

describe('/listings?brand=', () => {
  const renderListings = async (raw: Record<string, string>) =>
    renderToStaticMarkup(await ListingsPage({ searchParams: Promise.resolve(raw) }))

  it('filters by the brand, labels the chip, and keeps the brand in pagination links', async () => {
    mocks.rpc.mockResolvedValue({ data: ["Levi's", 'Nike'], error: null })
    mocks.searchListings.mockResolvedValue(
      searchOk(Array.from({ length: 24 }, (_, index) => item(`l${index}`)), 60, 0)
    )
    const html = await renderListings({ brand: 'levis', category: 'Bottoms & Trousers' })
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ brand: 'levis', category: 'Bottoms & Trousers', query: null })
    expect(html).toContain('Brand: Levi&#x27;s')
    expect(html).toContain('href="/listings?category=Bottoms+%26+Trousers&amp;brand=levis&amp;page=2"')
  })

  it('ordinary keyword search is unchanged: no brand filter is sent', async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null })
    mocks.searchListings.mockResolvedValue(searchOk([item('a')]))
    await renderListings({ q: 'levis' })
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ query: 'levis', brand: null })
  })
})

describe('SearchFilterChips brand panel', () => {
  const state = { ...parseListingSearchParams({ q: 'jackets', grade: 'A' }) }

  it('the Brand chip is hidden with no curated brands and nothing selected', () => {
    expect(renderToStaticMarkup(<SearchFilterChips state={state} brands={[]} />)).not.toContain('>Brand<')
  })

  it('a selected brand shows on its chip even when it has no listings now', () => {
    const html = renderToStaticMarkup(<SearchFilterChips state={{ ...state, brand: 'wrangler' }} brands={[]} />)
    expect(html).toContain('Brand: Wrangler')
  })

  it('brand options keep the query and other filters', () => {
    const html = renderToStaticMarkup(
      <SearchFilterChips state={state} brands={[{ slug: 'nike', name: 'Nike' }]} defaultOpenPanel="brand" />
    )
    expect(html).toContain('href="/listings?q=jackets&amp;brand=nike&amp;grade=A"')
    expect(html).toContain('href="/listings?q=jackets&amp;grade=A"') // Any brand
  })
})

describe('resolveBrandInput', () => {
  const resolve = (fields: { choice?: string; other?: string; brand?: string }, allowKeep = false) =>
    resolveBrandInput({ choice: fields.choice ?? null, other: fields.other ?? null, brand: fields.brand ?? null }, { allowKeep })

  it('a curated brand stores its canonical name', () => {
    expect(resolve({ choice: 'levis' })).toEqual({ ok: true, brand: "Levi's" })
    expect(resolve({ choice: 'ralph-lauren' })).toEqual({ ok: true, brand: 'Ralph Lauren' })
  })

  it('Mixed and Unbranded store their own values', () => {
    expect(resolve({ choice: 'mixed' })).toEqual({ ok: true, brand: 'Mixed' })
    expect(resolve({ choice: 'unbranded' })).toEqual({ ok: true, brand: 'Unbranded' })
  })

  it('Other stores the typed brand, only trimmed and whitespace-collapsed', () => {
    expect(resolve({ choice: 'other', other: '  Stüssy   Tribe ' })).toEqual({ ok: true, brand: 'Stüssy Tribe' })
    expect(resolve({ choice: 'other', other: 'ellesse' })).toEqual({ ok: true, brand: 'ellesse' })
    // A curated spelling typed under Other is kept as typed (it still matches by alias).
    expect(resolve({ choice: 'other', other: 'levis' })).toEqual({ ok: true, brand: 'levis' })
  })

  it('Other requires a real name, at most 120 characters', () => {
    expect(resolve({ choice: 'other', other: '   ' })).toEqual({ ok: false, error: 'Enter the brand name.' })
    expect(resolve({ choice: 'other' })).toEqual({ ok: false, error: 'Enter the brand name.' })
    expect(resolve({ choice: 'other', other: '-' })).toEqual({ ok: false, error: 'Enter the brand name.' })
    expect(resolve({ choice: 'other', other: 'x'.repeat(121) }).ok).toBe(false)
    expect(resolve({ choice: 'other', other: 'x'.repeat(120) }).ok).toBe(true)
  })

  it('the Other text is ignored unless Other is chosen', () => {
    expect(resolve({ choice: 'nike', other: 'Puma' })).toEqual({ ok: true, brand: 'Nike' })
  })

  it('no choice, an unknown choice, or "keep" outside edit is rejected', () => {
    expect(resolve({ choice: '' }).ok).toBe(false)
    expect(resolve({ choice: 'gucci' })).toEqual({ ok: false, error: 'Please choose a brand from the list.' })
    expect(resolve({ choice: 'keep' }).ok).toBe(false)
    expect(resolve({ choice: 'keep' }, true)).toEqual({ ok: true, keep: true })
  })

  it('without brand_choice, the original plain brand field still works', () => {
    expect(resolve({ brand: 'Dickies' })).toEqual({ ok: true, brand: 'Dickies' })
    expect(resolve({}).ok).toBe(false)
  })
})

describe('initialBrandSelection (edit form)', () => {
  it('only exact stored values select a choice', () => {
    expect(initialBrandSelection("Levi's")).toEqual({ choice: 'levis', other: '' })
    expect(initialBrandSelection('Mixed')).toEqual({ choice: 'mixed', other: '' })
    expect(initialBrandSelection('Unbranded')).toEqual({ choice: 'unbranded', other: '' })
  })

  it('legacy and custom values keep their stored value, never converted', () => {
    expect(initialBrandSelection('Levis')).toEqual({ choice: 'keep', other: 'Levis' })
    expect(initialBrandSelection('Dickies')).toEqual({ choice: 'keep', other: 'Dickies' })
    expect(initialBrandSelection('mixed')).toEqual({ choice: 'keep', other: 'mixed' })
    expect(initialBrandSelection('-')).toEqual({ choice: 'keep', other: '' })
    expect(initialBrandSelection('')).toEqual({ choice: 'keep', other: '' })
  })
})

describe('ListingBrandField', () => {
  const NATIVE = 'native'

  it('create: curated brands, Mixed, Unbranded and Other, nothing preselected, no text box', () => {
    const html = renderToStaticMarkup(<ListingBrandField selectClassName={NATIVE} />)
    expect(html).toContain('name="brand_choice"')
    for (const brand of CURATED_BRANDS) expect(html).toContain(`<option value="${brand.slug}">`)
    expect(html).toContain('<option value="mixed">Mixed brands</option>')
    expect(html).toContain('<option value="unbranded">Unbranded / unknown brand</option>')
    expect(html).toContain('<option value="other">Other brand…</option>')
    expect(html).toMatch(/<option value="" disabled="" selected="">Select a brand<\/option>/)
    expect(html).not.toContain('value="keep"')
    expect(html).not.toContain('name="brand_other"')
  })

  it('edit with a legacy value: "Keep current" is selected and shows the stored value', () => {
    const html = renderToStaticMarkup(
      <ListingBrandField selectClassName={NATIVE} initial={initialBrandSelection('-')} storedBrand="-" />
    )
    expect(html).toContain('<option value="keep" selected="">Keep current: “-”</option>')
    const blank = renderToStaticMarkup(
      <ListingBrandField selectClassName={NATIVE} initial={initialBrandSelection('')} storedBrand="" />
    )
    expect(blank).toContain('Keep current (no brand set)')
  })

  it('edit with an exact curated value selects it; no Keep option', () => {
    const html = renderToStaticMarkup(
      <ListingBrandField selectClassName={NATIVE} initial={initialBrandSelection('Nike')} storedBrand="Nike" />
    )
    expect(html).toContain('<option value="nike" selected="">Nike</option>')
    expect(html).not.toContain('value="keep"')
  })

  it('Other shows a required brand-name box, prefilled when editing', () => {
    const html = renderToStaticMarkup(
      <ListingBrandField selectClassName={NATIVE} initial={{ choice: 'other', other: 'Dickies' }} storedBrand="Dickies" />
    )
    const input = html.match(/<input[^>]*id="brand_other"[^>]*>/)?.[0] ?? ''
    expect(input).toContain('name="brand_other"')
    expect(input).toContain('required=""')
    expect(input).toContain('value="Dickies"')
  })
})

describe('createListing / updateListing brand handling', () => {
  function formData(fields: Record<string, string>) {
    const data = new FormData()
    const base = { title: 'Denim bale', description: '', category: 'Others', pieces_per_bale: '20', price: '100', available_quantity: '2', declared_grade: 'A' }
    for (const [key, value] of Object.entries({ ...base, ...fields })) data.set(key, value)
    return data
  }

  function createClientFake() {
    const insert = vi.fn()
    const client = {
      auth: { getUser: async () => ({ data: { user: { id: 'supplier-1' } } }) },
      from: () => ({
        insert: (payload: unknown) => (insert(payload), { select: () => ({ single: async () => ({ data: { id: 'new-1' }, error: null }) }) }),
      }),
    }
    return { client, insert }
  }

  function updateClientFake() {
    const update = vi.fn()
    const chain: Record<string, unknown> = {}
    chain.eq = () => chain
    chain.single = async () => ({ data: { status: 'Published' }, error: null })
    const updateChain: Record<string, unknown> = {}
    updateChain.eq = () => updateChain
    updateChain.select = async () => ({ data: [{ id: 'listing-1' }], error: null })
    const client = {
      auth: { getUser: async () => ({ data: { user: { id: 'supplier-1' } } }) },
      from: () => ({ select: () => chain, update: (payload: unknown) => (update(payload), updateChain) }),
    }
    return { client, update }
  }

  it('create stores the resolved brand: curated, Mixed, Unbranded, Other', async () => {
    for (const [fields, stored] of [
      [{ brand_choice: 'levis' }, "Levi's"],
      [{ brand_choice: 'mixed' }, 'Mixed'],
      [{ brand_choice: 'unbranded' }, 'Unbranded'],
      [{ brand_choice: 'other', brand_other: ' Dickies ' }, 'Dickies'],
    ] as const) {
      const { client, insert } = createClientFake()
      mocks.createClient.mockResolvedValue(client)
      expect(await createListing(null, formData(fields))).toMatchObject({ success: true })
      expect(insert.mock.calls[0][0]).toMatchObject({ brand: stored })
    }
  })

  it('create rejects Other without a name, before touching the database', async () => {
    const { client, insert } = createClientFake()
    mocks.createClient.mockResolvedValue(client)
    expect(await createListing(null, formData({ brand_choice: 'other', brand_other: '' }))).toEqual({
      success: false,
      error: 'Enter the brand name.',
    })
    expect(insert).not.toHaveBeenCalled()
  })

  it('edit with "keep" never writes the brand column; other choices do', async () => {
    let fake = updateClientFake()
    mocks.createClient.mockResolvedValue(fake.client)
    await expect(updateListing('listing-1', null, formData({ brand_choice: 'keep', price: '120' }))).rejects.toThrow('NEXT_REDIRECT')
    expect(fake.update.mock.calls[0][0]).not.toHaveProperty('brand')
    expect(fake.update.mock.calls[0][0]).toMatchObject({ price: 120 })

    fake = updateClientFake()
    mocks.createClient.mockResolvedValue(fake.client)
    await expect(updateListing('listing-1', null, formData({ brand_choice: 'wrangler' }))).rejects.toThrow('NEXT_REDIRECT')
    expect(fake.update.mock.calls[0][0]).toMatchObject({ brand: 'Wrangler' })
  })

  it('the original plain brand field still works for updates', async () => {
    const fake = updateClientFake()
    mocks.createClient.mockResolvedValue(fake.client)
    await expect(updateListing('listing-1', null, formData({ brand: "Levi's" }))).rejects.toThrow('NEXT_REDIRECT')
    expect(fake.update.mock.calls[0][0]).toMatchObject({ brand: "Levi's" })
  })
})
