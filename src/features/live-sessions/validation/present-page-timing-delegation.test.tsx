import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const mocks = vi.hoisted(() => ({
  profile: vi.fn(),
  timing: vi.fn(),
  workspaceProps: vi.fn(),
}))

vi.mock('@/features/auth/server/get-current-user-profile', () => ({ getCurrentUserProfile: mocks.profile }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ marker: 'cookie-client' })) }))
vi.mock('@/features/live-sessions/server/session-timing-core', () => ({ getLiveSessionTiming: mocks.timing }))
vi.mock('@/features/presentations/queries/get-presenting-context', () => ({ getActivePresentation: async () => null }))
vi.mock('@/features/listings/queries/get-my-listings', () => ({ getMyListings: async () => [] }))
vi.mock('@/features/live-sessions/queries/get-selected-listings-for-live-session', () => ({
  getSelectedListingsForLiveSession: async () => [],
}))
vi.mock('@/features/live-sessions/components/upcoming-listings-manager', () => ({ UpcomingListingsManager: () => null }))
vi.mock('@/features/live-sessions/components/supplier-live-workspace', () => ({
  SupplierLiveWorkspace: (props: unknown) => {
    mocks.workspaceProps(props)
    return <div data-testid="workspace" />
  },
}))

import PresentListingPage from '@/app/supplier/live-sessions/[sessionId]/present/page'

// The workspace page now reads the owned session and the server clock
// through the shared timing core; what it renders is unchanged.

const SESSION = {
  id: 's1',
  title: 'Denim drop',
  status: 'Live',
  started_at: '2026-10-12T10:00:00Z',
  ended_at: null,
  broadcast_started_at: '2026-10-12T10:00:40Z',
  broadcast_last_seen_at: '2026-10-12T10:19:55Z',
  startup_extended_at: null,
}

const TIMING = {
  status: 'Live',
  startedAt: '2026-10-12T10:00:00Z',
  broadcastStartedAt: '2026-10-12T10:00:40Z',
  broadcastLastSeenAt: '2026-10-12T10:19:55Z',
  startupExtendedAt: null,
  endedAt: null,
  serverNow: '2026-10-12T10:20:00.000Z',
}

const render = async () =>
  renderToStaticMarkup(await PresentListingPage({ params: Promise.resolve({ sessionId: 's1' }) }))

beforeEach(() => {
  mocks.profile.mockReset().mockResolvedValue({ id: 'u1', role: 'supplier', supplier_verification_status: 'Verified' })
  mocks.timing.mockReset()
  mocks.workspaceProps.mockReset()
})

describe('present page → getLiveSessionTiming', () => {
  it('passes the cookie client, the profile id as the user and the session id', async () => {
    mocks.timing.mockResolvedValue({ ok: true, session: SESSION, timing: TIMING })

    await render()

    expect(mocks.timing).toHaveBeenCalledTimes(1)
    expect(mocks.timing).toHaveBeenCalledWith({ supabase: { marker: 'cookie-client' }, user: { id: 'u1' } }, 's1')
  })

  it('Live: the workspace gets the same five timing fields, with the core’s server time', async () => {
    mocks.timing.mockResolvedValue({ ok: true, session: SESSION, timing: TIMING })

    const html = await render()

    expect(html).toContain('Denim drop')
    expect(mocks.workspaceProps).toHaveBeenCalledTimes(1)
    expect(mocks.workspaceProps.mock.calls[0][0]).toMatchObject({ sessionId: 's1' })
    expect((mocks.workspaceProps.mock.calls[0][0] as { timing: unknown }).timing).toEqual({
      startedAt: '2026-10-12T10:00:00Z',
      broadcastStartedAt: '2026-10-12T10:00:40Z',
      broadcastLastSeenAt: '2026-10-12T10:19:55Z',
      startupExtendedAt: null,
      serverNow: '2026-10-12T10:20:00.000Z',
    })
  })

  it('not found (missing, another supplier’s, or a failed read): the unchanged unavailable state', async () => {
    mocks.timing.mockResolvedValue({ ok: false, reason: 'not_found' })

    const html = await render()

    expect(html).toContain('This live session isn&#x27;t available')
    expect(mocks.workspaceProps).not.toHaveBeenCalled()
  })

  it('Expired: the expiry reason is still derived from the owned session', async () => {
    mocks.timing.mockResolvedValue({
      ok: true,
      session: { ...SESSION, status: 'Expired', ended_at: '2026-10-12T11:00:40Z' },
      timing: { ...TIMING, status: 'Expired', endedAt: '2026-10-12T11:00:40Z' },
    })

    const html = await render()

    expect(html).toContain('Maximum broadcast time reached')
    expect(mocks.workspaceProps).not.toHaveBeenCalled()
  })

  it('no profile: the timing core is never called', async () => {
    mocks.profile.mockResolvedValue(null)

    const html = await render()

    expect(html).toContain('Unable to load your profile')
    expect(mocks.timing).not.toHaveBeenCalled()
  })
})
