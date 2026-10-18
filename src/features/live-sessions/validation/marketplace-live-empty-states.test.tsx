import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LiveDiscoverySections } from '../components/live-discovery-sections'
import type * as PublicLiveSessionQueries from '../queries/get-public-live-sessions'

// The page-wiring tests below mock this module, so the query tests use
// the real implementations explicitly.
const actualQueries = () =>
  vi.importActual<typeof PublicLiveSessionQueries>('../queries/get-public-live-sessions')

const LIVE_EMPTY = 'No live sessions right now'
const LIVE_EMPTY_COPY = 'Check back soon to watch suppliers present their vintage stock live. You can explore the listings below'
const UPCOMING_EMPTY = 'No upcoming sessions'
const UPCOMING_EMPTY_COPY =
  'There are no scheduled live sessions at the moment. You can browse the listings below.'
const COMBINED_EMPTY = 'No one is live right now'

const live = [{ id: 'l1', title: 'Denim bales', availability: 'live' as const, presenting: null }]
const upcoming = [{ id: 'u1', title: 'Spring knitwear', scheduled_start_at: '2026-10-20T10:00:00.000Z' }]

function renderSections(
  liveSessions: typeof live,
  upcomingSessions: typeof upcoming,
  sectionEmptyStates?: { live: boolean; upcoming: boolean }
) {
  return renderToStaticMarkup(
    <LiveDiscoverySections
      liveSessions={liveSessions}
      upcomingSessions={upcomingSessions}
      compact
      sectionEmptyStates={sectionEmptyStates}
    />
  )
}

describe('LiveDiscoverySections — per-section empty states (marketplace)', () => {
  const both = { live: true, upcoming: true }

  it('both populated: cards in both sections, no empty states', () => {
    const html = renderSections(live, upcoming, both)
    expect(html).toContain('Live Now')
    expect(html).toContain('Upcoming')
    expect(html).toContain('Denim bales')
    expect(html).toContain('Spring knitwear')
    expect(html).not.toContain(LIVE_EMPTY)
    expect(html).not.toContain(UPCOMING_EMPTY)
  })

  it('Live empty: Live heading + empty state, Upcoming cards unchanged', () => {
    const html = renderSections([], upcoming, both)
    expect(html).toContain('Live Now')
    expect(html).toContain(LIVE_EMPTY)
    expect(html).toContain(LIVE_EMPTY_COPY)
    expect(html).toContain('Spring knitwear')
    expect(html).not.toContain(UPCOMING_EMPTY)
  })

  it('Upcoming empty: Upcoming heading + empty state, Live cards unchanged', () => {
    const html = renderSections(live, [], both)
    expect(html).toContain('Upcoming')
    expect(html).toContain(UPCOMING_EMPTY)
    expect(html).toContain(UPCOMING_EMPTY_COPY)
    expect(html).toContain('Denim bales')
    expect(html).not.toContain(LIVE_EMPTY)
  })

  it('both empty: both empty states, not the combined /live card', () => {
    const html = renderSections([], [], both)
    expect(html).toContain('Live Now')
    expect(html).toContain('Upcoming')
    expect(html).toContain(LIVE_EMPTY)
    expect(html).toContain(UPCOMING_EMPTY)
    expect(html).not.toContain(COMBINED_EMPTY)
    expect(html).not.toContain('0 sessions')
  })

  it('a section whose fetch failed shows no empty state and is left out', () => {
    const html = renderSections([], upcoming, { live: false, upcoming: true })
    expect(html).not.toContain('Live Now')
    expect(html).not.toContain(LIVE_EMPTY)
    expect(html).toContain('Spring knitwear')
  })

  it('without the prop (/live page), keeps the single combined empty card', () => {
    const html = renderSections([], [])
    expect(html).toContain(COMBINED_EMPTY)
    expect(html).not.toContain(LIVE_EMPTY)
    expect(html).not.toContain(UPCOMING_EMPTY)
  })

  it('without the prop (/live page), an empty section is still omitted', () => {
    const html = renderSections(live, [])
    expect(html).toContain('Denim bales')
    expect(html).not.toContain(UPCOMING_EMPTY)
    expect(html).not.toContain('>Upcoming<')
  })
})

function supabaseResolving(result: { data: unknown; error: unknown }) {
  return {
    from: () => ({
      select: () => ({ eq: () => ({ order: () => Promise.resolve(result) }) }),
    }),
  } as never
}

describe('fetchPublic*Sessions — failure is distinguishable from empty', () => {
  it('live: empty success vs error', async () => {
    const { fetchPublicLiveSessions } = await actualQueries()
    expect(await fetchPublicLiveSessions(supabaseResolving({ data: [], error: null }))).toEqual({
      ok: true,
      sessions: [],
    })
    expect(
      await fetchPublicLiveSessions(supabaseResolving({ data: null, error: { message: 'boom' } }))
    ).toEqual({ ok: false })
  })

  it('upcoming: empty success vs error; the list wrapper still collapses errors to []', async () => {
    const { fetchPublicUpcomingLiveSessions, getPublicUpcomingLiveSessions } = await actualQueries()
    expect(await fetchPublicUpcomingLiveSessions(supabaseResolving({ data: [], error: null }))).toEqual({
      ok: true,
      sessions: [],
    })
    const failing = supabaseResolving({ data: null, error: { message: 'boom' } })
    expect(await fetchPublicUpcomingLiveSessions(failing)).toEqual({ ok: false })
    expect(await getPublicUpcomingLiveSessions(failing)).toEqual([])
  })
})

// Page wiring: the marketplace page passes each fetch's success through,
// so a failed fetch never renders as an empty state.
const mocks = vi.hoisted(() => ({
  live: vi.fn(),
  upcoming: vi.fn(),
  listingSections: vi.fn(),
  covers: vi.fn(),
}))

// The homepage now includes the shared listing search box (a client
// component that uses the router); a static render needs a stub.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
const listingRatings = vi.hoisted(() => ({ get: vi.fn(async () => new Map()) }))
vi.mock('@/features/reviews/queries/get-reviews', () => ({ getListingRatings: listingRatings.get }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
  }),
}))
vi.mock('@/features/auth/server/get-current-user-profile', () => ({
  getCurrentUserProfile: async () => ({ id: 'user-1' }),
}))
vi.mock('@/features/listings/queries/get-homepage-listing-sections', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getHomepageListingSections: mocks.listingSections,
}))
vi.mock('@/features/listings/queries/get-listing-covers-by-ids', () => ({ getListingCoversByIds: mocks.covers }))
vi.mock('@/features/listings/queries/get-available-curated-brands', () => ({ getAvailableCuratedBrands: async () => ({ ok: true, brands: [] }) }))
vi.mock('@/features/live-sessions/queries/get-live-listings', () => ({ getLiveListingIdsForSessions: async () => new Set<string>() }))
vi.mock('@/features/live-sessions/queries/get-live-sessions-with-presenting', () => ({
  getLiveSessionsWithPresenting: async (_: unknown, sessions: { id: string; title: string; availability: string }[]) =>
    sessions.map((session) => ({ ...session, presenting: null })),
}))
vi.mock('@/features/live-sessions/queries/get-public-live-sessions', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchPublicLiveSessions: mocks.live,
  fetchPublicUpcomingLiveSessions: mocks.upcoming,
}))

async function renderHomePage() {
  const { default: HomePage } = await import('../../../app/(marketplace)/page')
  return renderToStaticMarkup(await HomePage())
}

const EMPTY_LISTING_SECTIONS = { newArrivals: { title: 'New Arrivals', viewAllHref: '/listings?sort=newest', listings: [] }, categories: [], failedCategories: [] }

beforeEach(() => {
  mocks.live.mockReset()
  mocks.upcoming.mockReset()
  mocks.listingSections.mockReset().mockResolvedValue(EMPTY_LISTING_SECTIONS)
  mocks.covers.mockReset().mockResolvedValue([])
})

describe('Marketplace page — Live & Upcoming wiring', () => {

  it('both fetches succeed empty: both empty states, heading and "See all" link kept', async () => {
    mocks.live.mockResolvedValue({ ok: true, sessions: [] })
    mocks.upcoming.mockResolvedValue({ ok: true, sessions: [] })
    const html = await renderHomePage()
    expect(html).toContain('Live &amp; Upcoming')
    expect(html).toContain('href="/live"')
    expect(html).toContain(LIVE_EMPTY)
    expect(html).toContain(UPCOMING_EMPTY)
  })

  it('Live fetch fails, Upcoming populated: no Live empty state, Upcoming cards shown', async () => {
    mocks.live.mockResolvedValue({ ok: false })
    mocks.upcoming.mockResolvedValue({ ok: true, sessions: upcoming })
    const html = await renderHomePage()
    expect(html).not.toContain(LIVE_EMPTY)
    expect(html).toContain('Spring knitwear')
  })

  it('both fetches fail: no empty states (as before), heading and link kept', async () => {
    mocks.live.mockResolvedValue({ ok: false })
    mocks.upcoming.mockResolvedValue({ ok: false })
    const html = await renderHomePage()
    expect(html).toContain('href="/live"')
    expect(html).not.toContain(LIVE_EMPTY)
    expect(html).not.toContain(UPCOMING_EMPTY)
    expect(html).not.toContain(COMBINED_EMPTY)
  })

  it('Live populated, Upcoming empty: Live cards + Upcoming empty state', async () => {
    mocks.live.mockResolvedValue({ ok: true, sessions: [{ id: 'l1', title: 'Denim bales', availability: 'live' }] })
    mocks.upcoming.mockResolvedValue({ ok: true, sessions: [] })
    const html = await renderHomePage()
    expect(html).toContain('Denim bales')
    expect(html).toContain(UPCOMING_EMPTY)
    expect(html).not.toContain(LIVE_EMPTY)
  })
})

describe('Marketplace loading state', () => {
  it('renders skeletons only, never an empty state', async () => {
    const { default: Loading } = await import('../../../app/(marketplace)/loading')
    const html = renderToStaticMarkup(<Loading />)
    expect(html).not.toContain(LIVE_EMPTY)
    expect(html).not.toContain(UPCOMING_EMPTY)
  })
})

describe('Homepage search', () => {
  it('shows the shared listing search box, which submits to /listings', async () => {
    mocks.live.mockResolvedValue({ ok: true, sessions: [] })
    mocks.upcoming.mockResolvedValue({ ok: true, sessions: [] })
    const html = await renderHomePage()
    expect(html).toContain('Find stock')
    expect(html).toContain('action="/listings"')
    expect(html).toMatch(/role="combobox"/)
    expect(html).not.toContain('type="hidden"') // a homepage search starts with no filters
    // The existing sections are still there.
    expect(html).toContain('Live &amp; Upcoming')
    expect(html).toContain('New Arrivals')
  })
})

const listing = (id: string, category: string) => ({
  id, title: `Listing ${id}`, brand: 'Levi’s', category, price: 100, declared_grade: 'A' as const,
  status: 'Published' as const, available_quantity: 3, pieces_per_bale: 20, created_at: '2026-10-01T10:00:00+00:00',
  supplier_display_name: 'Vault A', match_tier: 0 as const, relevance: 0,
})

describe('Homepage listing sections', () => {
  beforeEach(() => {
    mocks.live.mockResolvedValue({ ok: true, sessions: [] })
    mocks.upcoming.mockResolvedValue({ ok: true, sessions: [] })
  })

  it('renders New Arrivals then categories, after Live & Upcoming, keeping search and the #listings anchor', async () => {
    mocks.listingSections.mockResolvedValue({
      newArrivals: { title: 'New Arrivals', viewAllHref: '/listings?sort=newest', listings: [listing('n1', 'Shorts')] },
      categories: [{ title: 'Shorts', viewAllHref: '/listings?category=Shorts', listings: [listing('n1', 'Shorts')] }],
      failedCategories: [],
    })
    const html = await renderHomePage()
    expect(html).toContain('Find stock')
    expect(html).toContain('id="listings"')
    const live = html.indexOf('Live &amp; Upcoming')
    const newArrivals = html.indexOf('>New Arrivals</h2>')
    const shorts = html.indexOf('>Shorts</h2>')
    expect(live).toBeGreaterThan(-1)
    expect(newArrivals).toBeGreaterThan(live)
    expect(shorts).toBeGreaterThan(newArrivals)
    expect(html).toContain('href="/listings?sort=newest"')
    expect(html).toContain('href="/listings?category=Shorts"')
  })

  it('looks up covers once, batched, for the distinct listings shown (not the whole catalogue)', async () => {
    mocks.listingSections.mockResolvedValue({
      newArrivals: { title: 'New Arrivals', viewAllHref: '/listings?sort=newest', listings: [listing('a', 'Shorts'), listing('b', 'Others')] },
      categories: [
        { title: 'Shorts', viewAllHref: '/listings?category=Shorts', listings: [listing('a', 'Shorts')] },
        { title: 'Others', viewAllHref: '/listings?category=Others', listings: [listing('b', 'Others'), listing('c', 'Others')] },
      ],
      failedCategories: [],
    })
    mocks.covers.mockResolvedValue([{ listing_id: 'a', storage_path: 'a/cover.jpg' }])
    await renderHomePage()
    expect(mocks.covers).toHaveBeenCalledTimes(1)
    expect(mocks.covers.mock.calls[0][1]).toEqual(['a', 'b', 'c'])
  })

  it('reads card ratings once, batched, for the same listings, and shows them on the cards', async () => {
    listingRatings.get.mockClear()
    mocks.listingSections.mockResolvedValue({
      newArrivals: { title: 'New Arrivals', viewAllHref: '/listings?sort=newest', listings: [listing('a', 'Shorts'), listing('b', 'Others')] },
      categories: [{ title: 'Shorts', viewAllHref: '/listings?category=Shorts', listings: [listing('a', 'Shorts')] }],
      failedCategories: [],
    })
    listingRatings.get.mockResolvedValueOnce(new Map([['a', { average: 4.8, count: 12 }]]))
    const html = await renderHomePage()
    expect(listingRatings.get).toHaveBeenCalledTimes(1)
    expect(listingRatings.get.mock.calls[0][1]).toEqual(['a', 'b'])
    // Listing a appears in two sections, rated in both; b has no rating.
    expect(html.match(/Rated 4\.8 out of 5 from 12 reviews/g)).toHaveLength(2)
  })

  it('a failed New Arrivals query shows an error, not the empty catalogue; other sections still render', async () => {
    mocks.listingSections.mockResolvedValue({
      newArrivals: null,
      categories: [{ title: 'Shorts', viewAllHref: '/listings?category=Shorts', listings: [listing('s', 'Shorts')] }],
      failedCategories: [],
    })
    const html = await renderHomePage()
    expect(html).toContain('New arrivals couldn&#x27;t be loaded right now')
    expect(html).not.toContain('Nothing published yet')
    expect(html).toContain('>Shorts</h2>')
    expect(html).toContain('Live &amp; Upcoming')
  })
})
