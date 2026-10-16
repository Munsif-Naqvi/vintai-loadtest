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
  notFound: vi.fn(),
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
    expect(html).toContain('Starting soon')
    expect(html).toContain('Reconnecting…')
    expect(html).toContain('Upcoming · ')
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
  it('parses the URL and renders the directory', async () => {
    mocks.searchSuppliers.mockResolvedValue({ ok: true, suppliers: [hit(1, 'Denim King', 3)] })
    mocks.sessions.mockResolvedValue(sessionsOk([]))
    const html = renderToStaticMarkup(await SuppliersPage({ searchParams: Promise.resolve({ q: ' Denim  King ' }) }))
    expect(mocks.searchSuppliers.mock.calls[0][1]).toBe('Denim King')
    expect(html).toContain('>Suppliers</h1>')
    expect(html).toContain('Denim King')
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
    expect(html).toContain('>Live session</h2>')
    expect(html).not.toContain('href="/live/up-1/watch"') // live wins over upcoming
  })

  it('otherwise the next future session, linking to the watch page (which shows its start time)', async () => {
    mocks.sessions.mockResolvedValue(sessionsOk([[1, upcomingStatus(1, 60_000)]]))
    const html = await renderProfile()
    expect(html).toContain('>Upcoming session</h2>')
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
