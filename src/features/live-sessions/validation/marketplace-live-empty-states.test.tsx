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
}))

// The homepage now includes the shared listing search box (a client
// component that uses the router); a static render needs a stub.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
  }),
}))
vi.mock('@/features/auth/server/get-current-user-profile', () => ({
  getCurrentUserProfile: async () => ({ id: 'user-1' }),
}))
vi.mock('@/features/listings/queries/get-published-listings', () => ({ getPublishedListings: async () => [] }))
vi.mock('@/features/listings/queries/get-published-listing-covers', () => ({
  getPublishedListingCovers: async () => [],
}))
vi.mock('@/features/listings/components/listing-grid', () => ({ ListingGrid: () => null }))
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

describe('Marketplace page — Live & Upcoming wiring', () => {
  beforeEach(() => {
    mocks.live.mockReset()
    mocks.upcoming.mockReset()
  })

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
    expect(html).toContain('Fresh Listings')
  })
})
