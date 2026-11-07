import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type * as SearchSuppliersModule from '../queries/search-suppliers'
import type { SupplierSearchHit } from '../types'

// Page and composition tests mock the query modules; the query tests below
// use the real implementations through vi.importActual.
const mocks = vi.hoisted(() => ({
  searchSuppliers: vi.fn(),
  getPublicSupplierById: vi.fn(),
  sessions: vi.fn(),
  presenting: vi.fn(),
  searchListings: vi.fn(),
  covers: vi.fn(),
  previews: vi.fn(),
  notFound: vi.fn(),
  supplierReviews: vi.fn(),
  listingReviews: vi.fn(),
  supplierRatings: vi.fn(),
}))
vi.mock('@/features/listings/queries/get-supplier-listing-previews', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSupplierListingPreviews: mocks.previews,
}))
vi.mock('../queries/search-suppliers', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  searchSuppliers: mocks.searchSuppliers,
  getPublicSupplierById: mocks.getPublicSupplierById,
}))
vi.mock('@/features/live-sessions/queries/get-supplier-session-statuses', () => ({
  fetchSupplierSessionStatuses: mocks.sessions,
}))
vi.mock('@/features/live-sessions/queries/get-live-sessions-with-presenting', () => ({
  getLiveSessionsWithPresenting: mocks.presenting,
}))
vi.mock('@/features/listings/queries/search-listings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  searchListings: mocks.searchListings,
}))
vi.mock('@/features/reviews/queries/get-reviews', () => ({
  getSupplierReviews: mocks.supplierReviews,
  getListingReviews: mocks.listingReviews,
  getSupplierRatings: mocks.supplierRatings,
}))
vi.mock('@/features/listings/queries/get-listing-covers-by-ids', () => ({ getListingCoversByIds: mocks.covers }))
vi.mock('@/features/live-sessions/queries/get-live-listings', () => ({ getLiveListingIdsForSessions: async () => new Set<string>() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/suppliers',
  notFound: () => {
    mocks.notFound()
    throw new Error('NEXT_NOT_FOUND')
  },
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }) }) },
  }),
}))

import { parseSupplierDirectoryParams, buildSupplierDirectoryHref, supplierProfileHref } from './supplier-directory'
import { publicAvatarUrl } from './public-avatar-url'
import { getSupplierDirectory, sortDirectoryEntries, type SupplierDirectoryEntry } from '../queries/get-supplier-directory'
import { SupplierDirectory } from '../components/supplier-directory'
import { SupplierProfile } from '../components/supplier-profile'
import { authorizeRoute } from '@/features/auth/routing/authorize-route'
import { buildSearchHref, parseListingSearchParams } from '@/features/listings/validation/search-listings'
import type { Profile } from '@/features/auth/types'
import SuppliersPage from '@/app/suppliers/page'
import type { ListingCardData } from '@/features/listings/types'
import SupplierProfilePage from '@/app/suppliers/[id]/page'

const actual = () => vi.importActual<typeof SearchSuppliersModule>('../queries/search-suppliers')

const ID = (n: number) => `5eb5c000-0000-4000-8000-${String(n).padStart(12, '0')}`
const NOW = Date.parse('2026-10-16T12:00:00.000Z')
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString()

const hit = (n: number, name: string | null, match_tier: SupplierSearchHit['match_tier'] = null): SupplierSearchHit => ({
  id: ID(n), display_name: name, avatar_url: null, match_tier,
})
const liveStatus = (n: number, availability: 'live' | 'starting_soon' | 'reconnecting' = 'live') => ({
  live: { id: `live-${n}`, title: `Live ${n}`, availability }, upcoming: null,
})
const upcomingStatus = (n: number, inMs: number) => ({
  live: null, upcoming: { id: `up-${n}`, title: `Upcoming ${n}`, scheduled_start_at: iso(inMs) },
})
const sessionsOk = (entries: [number, ReturnType<typeof liveStatus> | ReturnType<typeof upcomingStatus>][]) => ({
  ok: true as const,
  bySupplierId: new Map(entries.map(([n, status]) => [ID(n), status])),
})

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset()
  mocks.covers.mockResolvedValue([])
  mocks.previews.mockResolvedValue({ ok: true, bySupplierId: new Map() })
  mocks.presenting.mockImplementation(async (_: unknown, sessions: { id: string; title: string; availability: string }[]) =>
    sessions.map((session) => ({ ...session, presenting: null }))
  )
})

// ---------------------------------------------------------------------------

describe('URL state: /suppliers?q=&live=1', () => {
  it('parses leniently: trims, collapses whitespace, blank = none, live only for 1/true', () => {
    expect(parseSupplierDirectoryParams({})).toEqual({ query: null, liveOnly: false })
    expect(parseSupplierDirectoryParams({ q: '   ' })).toEqual({ query: null, liveOnly: false })
    expect(parseSupplierDirectoryParams({ q: '  Denim   King ', live: '1' })).toEqual({ query: 'Denim King', liveOnly: true })
    expect(parseSupplierDirectoryParams({ live: 'true' }).liveOnly).toBe(true)
    expect(parseSupplierDirectoryParams({ live: 'yes' }).liveOnly).toBe(false)
    expect(parseSupplierDirectoryParams({ q: ['first', 'second'] }).query).toBe('first')
  })

  it('cuts an overlong query to 100 characters, never mid-character', () => {
    expect(Array.from(parseSupplierDirectoryParams({ q: 'a'.repeat(150) }).query!)).toHaveLength(100)
    const emoji = parseSupplierDirectoryParams({ q: '😀'.repeat(120) }).query!
    expect(Array.from(emoji)).toHaveLength(100)
    expect(emoji).toBe('😀'.repeat(100))
  })

  it('builds URLs without defaults and round-trips them', () => {
    expect(buildSupplierDirectoryHref({})).toBe('/suppliers')
    expect(buildSupplierDirectoryHref({ query: 'Levi’s & Co', liveOnly: true })).toBe('/suppliers?q=Levi%E2%80%99s+%26+Co&live=1')
    const state = { query: 'Levi’s & Co', liveOnly: true }
    const params = Object.fromEntries(new URL(buildSupplierDirectoryHref(state), 'https://vintai.test').searchParams)
    expect(parseSupplierDirectoryParams(params)).toEqual(state)
    expect(supplierProfileHref(ID(1))).toBe(`/suppliers/${ID(1)}`)
  })
})

describe('publicAvatarUrl: only the supplier’s own uploaded avatar is shown', () => {
  const base = 'https://proj.supabase.co'
  const own = `${base}/storage/v1/object/public/avatars/${ID(1)}/avatar?v=123`
  it('accepts the uploadAvatar() URL for this supplier', () => {
    expect(publicAvatarUrl(own, ID(1), base)).toBe(own)
    expect(publicAvatarUrl(own, ID(1), `${base}/`)).toBe(own)
  })
  it('rejects other hosts, other users’ folders, path tricks, and missing config', () => {
    expect(publicAvatarUrl('https://evil.example/track.png', ID(1), base)).toBeNull()
    expect(publicAvatarUrl(own, ID(2), base)).toBeNull()
    expect(publicAvatarUrl(`${base}/storage/v1/object/public/avatars/${ID(1)}/../${ID(2)}/avatar`, ID(1), base)).toBeNull()
    expect(publicAvatarUrl(null, ID(1), base)).toBeNull()
    expect(publicAvatarUrl(own, ID(1), undefined)).toBeNull()
  })
})

describe('searchSuppliers / getPublicSupplierById (real implementations)', () => {
  const rpcClient = (result: { data: unknown; error: unknown }) => {
    const rpc = vi.fn().mockResolvedValue(result)
    return { client: { rpc } as never, rpc }
  }

  it('calls search_suppliers with the query and maps only public fields (extra columns are stripped)', async () => {
    const { searchSuppliers } = await actual()
    const { client, rpc } = rpcClient({
      data: [{ id: ID(1), display_name: 'Denim King', avatar_url: 'https://evil.example/a.png', match_tier: 3, email: 'x@y.z', role: 'supplier', status: 'active' }],
      error: null,
    })
    const result = await searchSuppliers(client, 'denim king')
    expect(rpc).toHaveBeenCalledWith('search_suppliers', { p_query: 'denim king', p_supplier_id: null })
    expect(result).toEqual({ ok: true, suppliers: [{ id: ID(1), display_name: 'Denim King', avatar_url: null, match_tier: 3 }] })
  })

  it('a blank query lists everyone; an overlong query never reaches the database', async () => {
    const { searchSuppliers } = await actual()
    const { client, rpc } = rpcClient({ data: [], error: null })
    expect(await searchSuppliers(client, null)).toEqual({ ok: true, suppliers: [] })
    expect(rpc).toHaveBeenCalledWith('search_suppliers', { p_query: null, p_supplier_id: null })
    rpc.mockClear()
    expect(await searchSuppliers(client, 'a'.repeat(101))).toEqual({ ok: false, error: 'invalid_input' })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('a database error or unexpected shape is a failure, never zero suppliers', async () => {
    const { searchSuppliers, getPublicSupplierById } = await actual()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await searchSuppliers(rpcClient({ data: null, error: { code: 'XX', message: 'secret detail' } }).client, null)).toEqual({ ok: false, error: 'unavailable' })
    expect(await searchSuppliers(rpcClient({ data: { not: 'an array' }, error: null }).client, null)).toEqual({ ok: false, error: 'unavailable' })
    expect(await getPublicSupplierById(rpcClient({ data: null, error: { code: 'XX', message: 'x' } }).client, ID(1))).toEqual({ ok: false })
    consoleError.mockRestore()
  })

  it('by id: found, not found (unknown or ineligible), and malformed ids are not found without a database call', async () => {
    const { getPublicSupplierById } = await actual()
    const found = rpcClient({ data: [{ id: ID(1), display_name: 'Denim King', avatar_url: null, match_tier: null }], error: null })
    expect(await getPublicSupplierById(found.client, ID(1).toUpperCase())).toEqual({ ok: true, supplier: { id: ID(1), display_name: 'Denim King', avatar_url: null } })
    expect(found.rpc).toHaveBeenCalledWith('search_suppliers', { p_query: null, p_supplier_id: ID(1) })
    expect(await getPublicSupplierById(rpcClient({ data: [], error: null }).client, ID(2))).toEqual({ ok: true, supplier: null })
    const malformed = rpcClient({ data: [], error: null })
    expect(await getPublicSupplierById(malformed.client, 'not-a-uuid')).toEqual({ ok: true, supplier: null })
    expect(await getPublicSupplierById(malformed.client, "1' or '1'='1")).toEqual({ ok: true, supplier: null })
    expect(malformed.rpc).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------

const entry = (supplier: SupplierSearchHit, status: Partial<SupplierDirectoryEntry> = {}): SupplierDirectoryEntry => ({
  supplier, live: null, upcoming: null, ...status,
})
const names = (entries: SupplierDirectoryEntry[]) => entries.map((e) => e.supplier.display_name)

describe('directory ordering', () => {
  it('without a query: live, then upcoming (soonest first), then everyone else in name order', () => {
    const sorted = sortDirectoryEntries(
      [
        entry(hit(1, 'Alpha')),
        entry(hit(2, 'Bravo'), upcomingStatus(2, 2 * 3_600_000)),
        entry(hit(3, 'Charlie'), liveStatus(3)),
        entry(hit(4, 'Delta'), upcomingStatus(4, 3_600_000)),
        entry(hit(5, 'Echo')),
        entry(hit(6, 'Foxtrot'), liveStatus(6, 'starting_soon')),
      ],
      false
    )
    expect(names(sorted)).toEqual(['Charlie', 'Foxtrot', 'Delta', 'Bravo', 'Alpha', 'Echo'])
  })

  it('with a query: match tier first, then live, upcoming and name', () => {
    const sorted = sortDirectoryEntries(
      [
        entry(hit(1, 'Denim Kingdom', 2)),
        entry(hit(2, 'King Denim', 1), liveStatus(2)),
        entry(hit(3, 'Denim King', 3)),
        entry(hit(4, 'Kingdom Denim', 2), liveStatus(4)),
        entry(hit(5, 'Denm King', 0)),
      ],
      true
    )
    expect(names(sorted)).toEqual(['Denim King', 'Kingdom Denim', 'Denim Kingdom', 'King Denim', 'Denm King'])
  })

  it('duplicate names keep the database order (by id), whatever the input order of equal entries', () => {
    const a = entry(hit(6, 'Retro Rack', 3))
    const b = entry(hit(7, 'Retro Rack', 3))
    expect(sortDirectoryEntries([a, b], true)).toEqual([a, b])
    expect(sortDirectoryEntries([a, b], false)).toEqual([a, b])
  })

  it('live takes precedence over upcoming for the same supplier', () => {
    const both = entry(hit(1, 'Zulu'), { live: liveStatus(1).live, upcoming: upcomingStatus(1, 60_000).upcoming })
    const upcomingOnly = entry(hit(2, 'Alpha'), upcomingStatus(2, 60_000))
    expect(names(sortDirectoryEntries([upcomingOnly, both], false))).toEqual(['Zulu', 'Alpha'])
  })
})

describe('getSupplierDirectory', () => {
  const client = {} as never

  it('one entry per supplier, merged with session status; suppliers without sessions or listings stay listed', async () => {
    mocks.searchSuppliers.mockResolvedValue({ ok: true, suppliers: [hit(1, 'Alpha'), hit(2, 'Bravo'), hit(3, 'Charlie')] })
    mocks.sessions.mockResolvedValue(sessionsOk([[2, liveStatus(2)]]))
    const view = await getSupplierDirectory(client, { query: null, liveOnly: false }, NOW)
    if (view.kind !== 'ok') throw new Error('expected ok')
    expect(view.entries.map((e) => e.supplier.id)).toEqual([ID(2), ID(1), ID(3)])
    expect(new Set(view.entries.map((e) => e.supplier.id)).size).toBe(3)
    expect(view.sessionsAvailable).toBe(true)
    expect(mocks.searchSuppliers).toHaveBeenCalledWith(client, null)
    expect(mocks.sessions).toHaveBeenCalledWith(client, { nowMs: NOW })
  })

  it('live filter keeps only suppliers live now (any live availability), and combines with search', async () => {
    mocks.searchSuppliers.mockResolvedValue({ ok: true, suppliers: [hit(1, 'Denim A', 3), hit(2, 'Denim B', 1), hit(3, 'Denim C', 1)] })
    mocks.sessions.mockResolvedValue(sessionsOk([[2, liveStatus(2, 'reconnecting')], [3, upcomingStatus(3, 60_000)]]))
    const view = await getSupplierDirectory(client, { query: 'denim', liveOnly: true }, NOW)
    if (view.kind !== 'ok') throw new Error('expected ok')
    expect(view.entries.map((e) => e.supplier.id)).toEqual([ID(2)])
    expect(mocks.searchSuppliers).toHaveBeenCalledWith(client, 'denim')
  })

  it('supplier search failure is an error, not an empty directory', async () => {
    mocks.searchSuppliers.mockResolvedValue({ ok: false, error: 'unavailable' })
    mocks.sessions.mockResolvedValue(sessionsOk([]))
    expect(await getSupplierDirectory(client, { query: null, liveOnly: false }, NOW)).toEqual({ kind: 'error' })
  })

  it('session failure: suppliers still listed without status (flagged); with the live filter it is an error', async () => {
    mocks.searchSuppliers.mockResolvedValue({ ok: true, suppliers: [hit(1, 'Alpha')] })
    mocks.sessions.mockResolvedValue({ ok: false })
    expect(await getSupplierDirectory(client, { query: null, liveOnly: false }, NOW)).toEqual({
      kind: 'ok', sessionsAvailable: false, entries: [{ supplier: hit(1, 'Alpha'), live: null, upcoming: null }],
    })
    expect(await getSupplierDirectory(client, { query: null, liveOnly: true }, NOW)).toEqual({ kind: 'error' })
  })
})

// ---------------------------------------------------------------------------

describe('SupplierDirectory rendering', () => {
  const render = (state: { query: string | null; liveOnly: boolean }, view: Parameters<typeof SupplierDirectory>[0]['view']) =>
    renderToStaticMarkup(<SupplierDirectory state={state} view={view} />)

  it('cards link to /suppliers/[id] by id, with name, avatar fallback and status badges', () => {
    const html = render({ query: null, liveOnly: false }, {
      kind: 'ok', sessionsAvailable: true,
      entries: [
        entry(hit(1, 'Denim King'), liveStatus(1)),
        entry(hit(2, 'Kingsley Vintage'), liveStatus(2, 'starting_soon')),
        entry(hit(3, 'Retro Rack'), liveStatus(3, 'reconnecting')),
        entry({ ...hit(4, 'Bale House'), avatar_url: 'https://proj.supabase.co/storage/v1/object/public/avatars/x/avatar' }, upcomingStatus(4, 60_000)),
        entry(hit(5, null)),
      ],
    })
    expect(html).toContain(`href="/suppliers/${ID(1)}"`)
    expect(html).toContain('Denim King')
    expect(html).toContain('Live now')
    expect(html).toContain('Going live soon')
    expect(html).toContain('Live · reconnecting…')
    expect(html).toMatch(/>Going live <time/) // followed by the scheduled date and time
    expect(html).toContain('<img src="https://proj.supabase.co/storage/v1/object/public/avatars/x/avatar"')
    expect(html).toContain('>DK<')
    expect(html).toContain('Unnamed supplier')
    expect(html).toContain('5 suppliers')
  })

  it('search form submits to /suppliers, keeps the live filter, and the live chip toggles it', () => {
    const html = render({ query: 'denim', liveOnly: true }, { kind: 'ok', sessionsAvailable: true, entries: [entry(hit(1, 'Denim King'), liveStatus(1))] })
    expect(html).toContain('action="/suppliers"')
    expect(html).toContain('name="q"')
    expect(html).toContain('value="denim"')
    expect(html).toContain('<input type="hidden" name="live" value="1"/>')
    expect(html).toMatch(/<a aria-pressed="true"[^>]*href="\/suppliers\?q=denim">✓ Live now<\/a>/)
    expect(html).toContain('href="/suppliers?live=1"') // clear search keeps the filter
  })

  it('empty states are specific to the situation', () => {
    const empty = { kind: 'ok' as const, sessionsAvailable: true, entries: [] }
    expect(render({ query: null, liveOnly: false }, empty)).toContain('No suppliers yet')
    expect(render({ query: null, liveOnly: true }, empty)).toContain('No suppliers are live right now')
    expect(render({ query: 'zzz', liveOnly: false }, empty)).toContain('No suppliers match “zzz”')
  })

  it('a failure renders an error with retry, never an empty state', () => {
    const html = render({ query: 'denim', liveOnly: false }, { kind: 'error' })
    expect(html).toContain('Suppliers couldn&#x27;t be loaded')
    expect(html).toContain('role="alert"')
    expect(html).not.toContain('No suppliers')
  })

  it('unavailable session status is said out loud, not shown as "nobody live"', () => {
    const html = render({ query: null, liveOnly: false }, { kind: 'ok', sessionsAvailable: false, entries: [entry(hit(1, 'Alpha'))] })
    expect(html).toContain('Live and upcoming session status is unavailable right now')
  })
})

describe('/suppliers page', () => {
  beforeEach(() => {
    mocks.supplierRatings.mockResolvedValue(new Map())
  })

  it('each supplier section shows their own rating beside the name; suppliers without reviews show none', async () => {
    mocks.searchSuppliers.mockResolvedValue({ ok: true, suppliers: [hit(1, 'Denim King'), hit(2, 'Retro Rack')] })
    mocks.sessions.mockResolvedValue(sessionsOk([]))
    mocks.supplierRatings.mockResolvedValue(new Map([[ID(1), { average: 4.87, count: 27 }]]))
    const html = renderToStaticMarkup(await SuppliersPage({ searchParams: Promise.resolve({}) }))
    // One batched read for every listed supplier.
    expect(mocks.supplierRatings).toHaveBeenCalledTimes(1)
    expect(mocks.supplierRatings.mock.calls[0][1]).toEqual([ID(1), ID(2)])
    // Beside the name: same row, right after it.
    expect(html).toMatch(/>Denim King<\/p><p[^>]*><span aria-hidden="true" class="text-gold">★<\/span><span aria-hidden="true"[^>]*>4\.9<\/span><span aria-hidden="true"[^>]*>\(27\)<\/span><span class="sr-only">Rated 4\.9 out of 5 from 27 reviews<\/span>/)
    const retro = html.slice(html.indexOf('>Retro Rack<'))
    expect(retro.slice(0, retro.indexOf('</li>'))).not.toContain('★')
    expect(html.match(/Rated /g)).toHaveLength(1)
  })

  it('parses the URL and renders the directory', async () => {
    mocks.searchSuppliers.mockResolvedValue({ ok: true, suppliers: [hit(1, 'Denim King', 3)] })
    mocks.sessions.mockResolvedValue(sessionsOk([]))
    const html = renderToStaticMarkup(await SuppliersPage({ searchParams: Promise.resolve({ q: ' Denim  King ' }) }))
    expect(mocks.searchSuppliers.mock.calls[0][1]).toBe('Denim King')
    expect(html).toContain('>Suppliers</h1>')
    expect(html).toContain('Denim King')
  })

  it('loads previews once for every listed supplier, and covers once for every preview', async () => {
    mocks.searchSuppliers.mockResolvedValue({ ok: true, suppliers: [hit(1, 'Denim King'), hit(2, 'Retro Rack'), hit(3, 'Bale House')] })
    mocks.sessions.mockResolvedValue(sessionsOk([]))
    mocks.previews.mockResolvedValue({ ok: true, bySupplierId: new Map([[ID(1), [preview(1), preview(2)]], [ID(3), [preview(3)]]]) })
    const html = renderToStaticMarkup(await SuppliersPage({ searchParams: Promise.resolve({}) }))
    expect(mocks.previews).toHaveBeenCalledTimes(1)
    expect(mocks.previews.mock.calls[0][1]).toEqual([ID(1), ID(2), ID(3)])
    expect(mocks.covers).toHaveBeenCalledTimes(1)
    expect(mocks.covers.mock.calls[0][1]).toEqual([preview(1).id, preview(2).id, preview(3).id])
    expect(html).toContain('Preview 2')
  })

  it('a preview failure still lists every supplier, without previews', async () => {
    mocks.searchSuppliers.mockResolvedValue({ ok: true, suppliers: [hit(1, 'Denim King')] })
    mocks.sessions.mockResolvedValue(sessionsOk([]))
    mocks.previews.mockResolvedValue({ ok: false })
    const html = renderToStaticMarkup(await SuppliersPage({ searchParams: Promise.resolve({}) }))
    expect(html).toContain('Denim King')
    expect(html).not.toContain('View all listings')
  })
})

// ---------------------------------------------------------------------------

const preview = (n: number, patch: Partial<ListingCardData> = {}): ListingCardData => ({
  id: `11111111-0000-4000-8000-${String(n).padStart(12, '0')}`, title: `Preview ${n}`, brand: 'Carhartt', price: 100 + n,
  declared_grade: 'A', status: 'Published', available_quantity: 3, pieces_per_bale: 20, created_at: iso(-n * 60_000),
  supplier_display_name: 'Denim King', ...patch,
})

describe('getSupplierListingPreviews (real implementation)', () => {
  const real = () =>
    vi.importActual<typeof import('@/features/listings/queries/get-supplier-listing-previews')>(
      '@/features/listings/queries/get-supplier-listing-previews'
    )

  // A fake client recording each request's chained calls; every request
  // resolves to the next queued response.
  function fakeClient(responses: { data: unknown; error: unknown }[]) {
    const requests: unknown[][][] = []
    const client = {
      from: (table: string) => {
        const calls: unknown[][] = [['from', table]]
        requests.push(calls)
        const response = responses[requests.length - 1] ?? { data: [], error: null }
        const chain: Record<string, unknown> = {}
        for (const method of ['select', 'in', 'order', 'limit']) {
          chain[method] = (...args: unknown[]) => (calls.push([method, ...args]), chain)
        }
        chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(response).then(resolve)
        return chain
      },
    }
    return { client: client as never, requests }
  }

  const row = (n: number, name: string | null, listings: Record<string, unknown>[]) => ({ id: ID(n), display_name: name, listings })
  const dbListing = (n: number, status = 'Published') => {
    const rest: Partial<ListingCardData> = preview(n, { status: status as ListingCardData['status'] })
    delete rest.supplier_display_name
    return rest
  }

  it('one request for the whole directory: 4 newest public listings per supplier, card fields only', async () => {
    const { getSupplierListingPreviews } = await real()
    const { client, requests } = fakeClient([{ data: [row(1, 'Denim King', [dbListing(1), dbListing(2)]), row(2, 'Retro Rack', [])], error: null }])
    const result = await getSupplierListingPreviews(client, [ID(1), ID(2), ID(1)])

    expect(requests).toHaveLength(1)
    const calls = requests[0]
    expect(calls).toContainEqual(['from', 'users'])
    expect(calls).toContainEqual(['select', 'id, display_name, listings!supplier_id(id, title, brand, price, declared_grade, status, available_quantity, pieces_per_bale, created_at)'])
    expect(calls).toContainEqual(['in', 'id', [ID(1), ID(2)]]) // deduplicated
    expect(calls).toContainEqual(['in', 'listings.status', ['Published', 'OutOfStock']])
    expect(calls).toContainEqual(['order', 'created_at', { referencedTable: 'listings', ascending: false }])
    expect(calls).toContainEqual(['order', 'id', { referencedTable: 'listings', ascending: false }])
    expect(calls).toContainEqual(['limit', 4, { referencedTable: 'listings' }])

    expect(result.ok && result.bySupplierId.get(ID(1))?.map((item) => [item.title, item.supplier_display_name])).toEqual([
      ['Preview 1', 'Denim King'],
      ['Preview 2', 'Denim King'],
    ])
    // No listings: no entry, so no preview block.
    expect(result.ok && result.bySupplierId.has(ID(2))).toBe(false)
  })

  it('never more than four per supplier, whatever comes back', async () => {
    const { getSupplierListingPreviews } = await real()
    const { client } = fakeClient([{ data: [row(1, 'A', [1, 2, 3, 4, 5, 6].map((n) => dbListing(n)))], error: null }])
    const result = await getSupplierListingPreviews(client, [ID(1)])
    expect(result.ok && result.bySupplierId.get(ID(1))).toHaveLength(4)
  })

  it('a Draft or Archived row is refused (the whole result fails), never shown', async () => {
    const { getSupplierListingPreviews } = await real()
    for (const status of ['Draft', 'Archived']) {
      const { client } = fakeClient([{ data: [row(1, 'A', [dbListing(1, status)])], error: null }])
      expect(await getSupplierListingPreviews(client, [ID(1)])).toEqual({ ok: false })
    }
  })

  it('large directories are split into a few requests of 100, not one per supplier', async () => {
    const { getSupplierListingPreviews } = await real()
    const ids = Array.from({ length: 250 }, (_, index) => ID(index + 1))
    const { client, requests } = fakeClient([])
    await getSupplierListingPreviews(client, ids)
    expect(requests).toHaveLength(3)
    expect(requests.map((calls) => (calls.find(([method, column]) => method === 'in' && column === 'id')![2] as string[]).length)).toEqual([100, 100, 50])
  })

  it('no suppliers: no request; a failed request is ok:false', async () => {
    const { getSupplierListingPreviews } = await real()
    const empty = fakeClient([])
    expect(await getSupplierListingPreviews(empty.client, [])).toEqual({ ok: true, bySupplierId: new Map() })
    expect(empty.requests).toHaveLength(0)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const failing = fakeClient([{ data: null, error: { code: 'x', message: 'boom' } }])
    expect(await getSupplierListingPreviews(failing.client, [ID(1)])).toEqual({ ok: false })
  })
})

describe('SupplierDirectory listing previews', () => {
  const view = (entries: SupplierDirectoryEntry[]) => ({ kind: 'ok' as const, sessionsAvailable: true, entries })
  const render = (entries: SupplierDirectoryEntry[], previews: Map<string, ListingCardData[]>) =>
    renderToStaticMarkup(
      <SupplierDirectory
        state={{ query: null, liveOnly: false }}
        view={view(entries)}
        previewsBySupplierId={previews}
        coverUrlByListingId={new Map([[preview(1).id, 'https://cdn.test/cover-1.jpg']])}
      />
    )
  const supplierBlock = (html: string, n: number) => {
    const start = html.indexOf(`href="/suppliers/${ID(n)}"`)
    const end = html.indexOf('</li>', start)
    return html.slice(start, end)
  }

  it('shows up to four listing cards per supplier, each linking to its listing, with covers', () => {
    const html = render(
      [entry(hit(1, 'Denim King')), entry(hit(2, 'Retro Rack'))],
      new Map([
        [ID(1), [1, 2, 3, 4, 5].map((n) => preview(n))],
        [ID(2), [preview(6)]],
      ])
    )
    const denim = supplierBlock(html, 1)
    for (const n of [1, 2, 3, 4]) expect(denim).toContain(`href="/listings/${preview(n).id}"`)
    expect(denim).not.toContain(preview(5).id)
    expect(denim).toContain('<img src="https://cdn.test/cover-1.jpg" alt="Preview 1"')
    // Fewer than four renders just those.
    const retro = supplierBlock(html, 2)
    expect(retro.match(/href="\/listings\/[^"?]+"/g)).toHaveLength(1)
  })

  it('View all listings opens /listings filtered to the supplier, newest first, with an accessible name', () => {
    const html = render([entry(hit(1, 'Denim King'))], new Map([[ID(1), [preview(1)]]]))
    expect(buildSearchHref({ supplierId: ID(1), sort: 'newest' })).toBe(`/listings?supplier=${ID(1)}&sort=newest`)
    expect(html).toContain(`href="/listings?supplier=${ID(1)}&amp;sort=newest"`)
    // An arrow at the end of the row (sm up) and a text link under it (phones), both named.
    expect(html).toMatch(/<a aria-label="View all listings from Denim King"[^>]*sm:flex[^>]*href="\/listings\?supplier=[^"]+&amp;sort=newest">/)
    expect(html).toMatch(/sm:hidden" href="\/listings\?supplier=[^"]+&amp;sort=newest">View all listings<span class="sr-only"> from Denim King<\/span>/)
    // Not in the supplier details column (name, status, future details).
    const details = html.slice(html.indexOf(`href="/suppliers/${ID(1)}"`), html.indexOf('role="region"'))
    expect(details).not.toContain('View all listings')
  })

  it('a supplier without public listings shows no preview block and no View all', () => {
    const html = render([entry(hit(1, 'Denim King')), entry(hit(2, 'Retro Rack'))], new Map([[ID(1), [preview(1)]]]))
    const retro = supplierBlock(html, 2)
    expect(retro).toContain('Retro Rack')
    expect(retro).not.toContain('View all listings')
    expect(retro).not.toContain('/listings')
    expect(retro).not.toContain('role="region"')
  })

  it('profile links stay, and no link is ever nested inside another', () => {
    const html = render([entry(hit(1, 'Denim King'), liveStatus(1))], new Map([[ID(1), [1, 2, 3, 4].map((n) => preview(n))]]))
    expect(html).toContain(`href="/suppliers/${ID(1)}"`)
    expect(html).toContain('Live now')
    let depth = 0
    for (const tag of html.match(/<a\b|<\/a>/g) ?? []) {
      depth += tag === '</a>' ? -1 : 1
      expect(depth).toBeLessThanOrEqual(1)
    }
  })
})

// ---------------------------------------------------------------------------

const listing = (id: string, status: 'Published' | 'OutOfStock' = 'Published') => ({
  id, title: `Listing ${id}`, brand: 'Levi’s', category: 'Shorts', price: 100, declared_grade: 'A' as const, status,
  available_quantity: status === 'OutOfStock' ? 0 : 3, pieces_per_bale: 20, created_at: iso(0),
  supplier_display_name: 'Denim King', match_tier: 0 as const, relevance: 0,
})
const listingsOk = (items: ReturnType<typeof listing>[], total = items.length) => ({
  ok: true as const,
  data: { items, total, limit: 12, offset: 0, scope: 'direct' as const, interpretation: null },
})

async function renderProfile(id = ID(1)) {
  return renderToStaticMarkup(await SupplierProfilePage({ params: Promise.resolve({ id }) }))
}

describe('/suppliers/[id] page', () => {
  beforeEach(() => {
    mocks.getPublicSupplierById.mockResolvedValue({ ok: true, supplier: { id: ID(1), display_name: 'Denim King', avatar_url: null } })
    mocks.sessions.mockResolvedValue(sessionsOk([]))
    mocks.searchListings.mockResolvedValue(listingsOk([]))
    mocks.supplierReviews.mockResolvedValue({ ok: true, summary: { ratingCount: 0, ratingAverage: null, writtenCount: 0, reviews: [] } })
  })

  it('shows the supplier’s own reviews (direct supplier ratings), never listing reviews', async () => {
    mocks.supplierReviews.mockResolvedValue({
      ok: true,
      summary: {
        ratingCount: 3, ratingAverage: 4, writtenCount: 1,
        reviews: [{ id: 'r1', rating: 5, body: 'Fast, friendly supplier.', created_at: iso(0), reviewer_initial: 'J', verified_purchase: true }],
      },
    })
    const html = await renderProfile()
    expect(mocks.supplierReviews).toHaveBeenCalledWith(expect.anything(), ID(1))
    expect(mocks.listingReviews).not.toHaveBeenCalled()
    expect(html).toContain('>Supplier Reviews</h2>')
    expect(html).not.toContain('Listing reviews')
    expect(html).toContain('>4.0</span>')
    expect(html).toContain('3 ratings from verified purchases of this supplier')
    expect(html).toContain('Fast, friendly supplier.')
    expect(html).toContain('✓ Verified purchase')
  })

  it('header: the supplier rating (★ average (N reviews)) under the name; the reviews section stays last', async () => {
    mocks.supplierReviews.mockResolvedValue({
      ok: true,
      summary: { ratingCount: 27, ratingAverage: 4.87, writtenCount: 0, reviews: [] },
    })
    mocks.searchListings.mockResolvedValue(listingsOk([listing('a')]))
    const html = await renderProfile()
    const nameAt = html.indexOf('Denim King</h1>')
    const ratingAt = html.indexOf('Rated 4.9 out of 5 from 27 reviews')
    expect(ratingAt).toBeGreaterThan(nameAt)
    expect(ratingAt).toBeLessThan(html.indexOf('supplier-session-heading'))
    expect(html).toContain('(27 reviews)')
    // The detailed section is unchanged and still after the listings.
    expect(html.indexOf('>Supplier Reviews</h2>')).toBeGreaterThan(html.indexOf('href="/listings/a"'))
    expect(html.match(/Rated 4\.9 out of 5/g)).toHaveLength(2) // header + section summary
  })

  it('header: no supplier reviews (or a failed read) shows no header rating', async () => {
    let html = await renderProfile()
    expect(html).not.toContain('reviews)')
    expect(html).not.toContain('★')
    mocks.supplierReviews.mockResolvedValue({ ok: false })
    html = await renderProfile()
    expect(html).not.toContain('reviews)')
  })

  it('no supplier reviews: "No reviews yet", never a 0.0 rating', async () => {
    const html = await renderProfile()
    expect(html).toContain('No reviews yet.')
    expect(html).not.toContain('0.0')
  })

  it('a failed review read shows an error in that section only', async () => {
    mocks.supplierReviews.mockResolvedValue({ ok: false })
    mocks.searchListings.mockResolvedValue(listingsOk([listing('a')]))
    const html = await renderProfile()
    expect(html).toContain('Reviews couldn&#x27;t be loaded right now')
    expect(html).not.toContain('No reviews yet.')
    expect(html).toContain('href="/listings/a"')
  })

  it('404s for unknown, ineligible and malformed ids', async () => {
    mocks.getPublicSupplierById.mockResolvedValue({ ok: true, supplier: null })
    await expect(renderProfile(ID(99))).rejects.toThrow('NEXT_NOT_FOUND')
    await expect(renderProfile('not-a-uuid')).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mocks.notFound).toHaveBeenCalledTimes(2)
    expect(mocks.searchListings).not.toHaveBeenCalled()
  })

  it('a failed supplier lookup is an error (error.tsx), not a 404', async () => {
    mocks.getPublicSupplierById.mockResolvedValue({ ok: false })
    await expect(renderProfile()).rejects.toThrow('Supplier profile could not be loaded.')
    expect(mocks.notFound).not.toHaveBeenCalled()
  })

  it('loads this supplier’s public listings, newest first, through the shared search, and its sessions only', async () => {
    mocks.searchListings.mockResolvedValue(listingsOk([listing('a'), listing('b', 'OutOfStock')], 30))
    mocks.covers.mockResolvedValue([{ listing_id: 'a', storage_path: 'a/cover.jpg' }])
    const html = await renderProfile()
    expect(mocks.searchListings.mock.calls[0][1]).toMatchObject({ supplierId: ID(1), sort: 'newest', limit: 12, query: null, category: null, scope: 'direct' })
    expect(mocks.sessions.mock.calls[0][1]).toEqual({ supplierId: ID(1) })
    expect(mocks.covers.mock.calls[0][1]).toEqual(['a', 'b'])
    expect(html).toContain('>Denim King</h1>')
    expect(html).toContain('href="/listings/a"')
    expect(html).toContain('Out of stock')
    expect(html).toContain('https://cdn.test/a/cover.jpg')
    // View All: /listings filtered to this supplier, same order.
    expect(html).toContain(`href="/listings?supplier=${ID(1)}&amp;sort=newest"`)
    expect(html).toContain('View all 30 listings')
  })

  it('an active live session is shown prominently and links to the watch page', async () => {
    mocks.sessions.mockResolvedValue(sessionsOk([[1, { live: liveStatus(1).live, upcoming: upcomingStatus(1, 60_000).upcoming }]]))
    const html = await renderProfile()
    expect(mocks.presenting).toHaveBeenCalledWith(expect.anything(), [liveStatus(1).live])
    expect(html).toContain('href="/live/live-1/watch"')
    expect(html).toContain('>Denim King&#x27;s Live session</h2>')
    expect(html).not.toContain('href="/live/up-1/watch"') // live wins over upcoming
  })

  it('otherwise the next future session, linking to the watch page (which shows its start time)', async () => {
    mocks.sessions.mockResolvedValue(sessionsOk([[1, upcomingStatus(1, 60_000)]]))
    const html = await renderProfile()
    expect(html).toContain('>Denim King&#x27;s Upcoming session</h2>')
    expect(html).toContain('href="/live/up-1/watch"')
    expect(html).toContain('Upcoming 1')
    expect(mocks.presenting).not.toHaveBeenCalled()
  })

  it('no sessions and no listings: calm empty states, no View All', async () => {
    const html = await renderProfile()
    expect(html).toContain('No live or upcoming sessions right now.')
    expect(html).toContain('No listings yet')
    expect(html).not.toContain('View all')
  })

  it('session or listing failures render errors, not empty states', async () => {
    mocks.sessions.mockResolvedValue({ ok: false })
    mocks.searchListings.mockResolvedValue({ ok: false, error: 'unavailable' })
    const html = await renderProfile()
    expect(html).toContain('Live session information couldn&#x27;t be loaded right now')
    expect(html).toContain('Listings couldn&#x27;t be loaded right now')
    expect(html).not.toContain('No live or upcoming sessions')
    expect(html).not.toContain('No listings yet')
    expect(html.match(/role="alert"/g)).toHaveLength(2)
  })
})

describe('SupplierProfile never renders private fields', () => {
  it('shows only name and avatar from the supplier record', () => {
    const supplier = { id: ID(1), display_name: 'Denim King', avatar_url: null, email: 'owner@example.com', role: 'supplier', status: 'active', supplier_verification_status: 'Verified' }
    const html = renderToStaticMarkup(
      <SupplierProfile
        supplier={supplier as never}
        sessions={{ ok: true, live: null, upcoming: null }}
        listings={{ ok: true, items: [], total: 0 }}
        coverUrlByListingId={new Map()}
        viewAllHref="/listings"
      />
    )
    for (const value of ['owner@example.com', 'Verified', '>active<', '>supplier<']) expect(html).not.toContain(value)
  })
})

// ---------------------------------------------------------------------------

describe('supplier filter on /listings (the profile’s View All)', () => {
  it('round-trips with search, category and sort; invalid ids are dropped', () => {
    const href = buildSearchHref({ query: 'jacket', category: 'Shorts', supplierId: ID(1), sort: 'price_asc' })
    expect(href).toBe(`/listings?q=jacket&category=Shorts&supplier=${ID(1)}&sort=price_asc`)
    const params = Object.fromEntries(new URL(href, 'https://vintai.test').searchParams)
    expect(parseListingSearchParams(params)).toMatchObject({ query: 'jacket', category: 'Shorts', supplierId: ID(1), sort: 'price_asc' })
    expect(parseListingSearchParams({ supplier: 'nope' }).supplierId).toBeNull()
    expect(parseListingSearchParams({ supplier: ID(1).toUpperCase() }).supplierId).toBe(ID(1))
  })
})

describe('routing: /suppliers is public, /supplier stays protected', () => {
  const profile = (patch: Partial<Profile>): Profile => ({
    id: ID(1), role: 'reseller', display_name: 'x', avatar_url: null, status: 'active',
    supplier_verification_status: 'NotApplied', created_at: '', updated_at: '', ...patch,
  })
  it('every role may open /suppliers and profiles', () => {
    for (const p of [profile({}), profile({ role: 'supplier', supplier_verification_status: 'Pending' }), profile({ role: 'supplier', supplier_verification_status: 'Verified' })]) {
      expect(authorizeRoute(p, '/suppliers')).toEqual({ allowed: true })
      expect(authorizeRoute(p, `/suppliers/${ID(2)}`)).toEqual({ allowed: true })
    }
  })
  it('the /supplier workspace rules are unchanged', () => {
    expect(authorizeRoute(profile({}), '/supplier').allowed).toBe(false)
    expect(authorizeRoute(profile({ role: 'supplier', supplier_verification_status: 'Pending' }), '/supplier/listings').allowed).toBe(false)
    expect(authorizeRoute(profile({ role: 'supplier', supplier_verification_status: 'Verified' }), '/supplier/listings').allowed).toBe(true)
  })
})
