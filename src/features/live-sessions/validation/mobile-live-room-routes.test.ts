import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/bearer', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/supabase/bearer')>()
  return { getBearerContext: vi.fn(real.getBearerContext) }
})
vi.mock('@/features/presentations/server/present-listing-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/presentations/server/present-listing-core')>()),
  presentListingCore: vi.fn(),
}))
vi.mock('@/features/live-sessions/server/upcoming-selection-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/live-sessions/server/upcoming-selection-core')>()),
  selectListingCore: vi.fn(),
  deselectListingCore: vi.fn(),
}))
vi.mock('@/features/live-sessions/queries/cached', () => ({ getCachedRoomViewerCounts: vi.fn() }))

import { getBearerContext } from '../../../lib/supabase/bearer'
import { presentListingCore, PRESENT_REFUSED_MESSAGE } from '../../presentations/server/present-listing-core'
import { deselectListingCore, selectListingCore, SELECT_REFUSED_MESSAGE, DESELECT_FAILED_MESSAGE } from '../server/upcoming-selection-core'
import { getCachedRoomViewerCounts } from '../queries/cached'
import { POST as present } from '../../../app/api/mobile/live-sessions/[sessionId]/present/route'
import { POST as addUpcoming, DELETE as removeUpcoming } from '../../../app/api/mobile/live-sessions/[sessionId]/upcoming/[listingId]/route'
import { GET as viewerCounts } from '../../../app/api/mobile/live-sessions/viewer-counts/route'

const SESSION_ID = '11111111-1111-4111-8111-111111111111'
const LISTING_ID = '22222222-2222-4222-8222-222222222222'
const CTX = { supabase: { marker: 'bearer-client' }, user: { id: 'supplier-1' } }

const req = (method = 'POST', body?: unknown, auth = 'Bearer token-1', url = 'http://x/api/mobile') =>
  new Request(url, {
    method,
    headers: { ...(auth ? { authorization: auth } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
const sessionParams = (sessionId = SESSION_ID) => ({ params: Promise.resolve({ sessionId }) })
const upcomingParams = (sessionId = SESSION_ID, listingId = LISTING_ID) => ({ params: Promise.resolve({ sessionId, listingId }) })

function signedIn() {
  vi.mocked(getBearerContext).mockResolvedValueOnce({ ok: true, ctx: CTX } as never)
}

async function expectError(response: Response, status: number, code: string, message?: string) {
  expect(response.status).toBe(status)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  const body = await response.json()
  expect(body.error).toEqual({ code, message: message ?? expect.any(String) })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('POST /api/mobile/live-sessions/:id/present (switch item, tells the room)', () => {
  it('200 { presentationId }; the core gets the Bearer context, session and listing', async () => {
    signedIn()
    vi.mocked(presentListingCore).mockResolvedValue({ success: true, presentationId: 'pres-9' })

    const response = await present(req('POST', { listingId: LISTING_ID }), sessionParams())

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ presentationId: 'pres-9' })
    expect(presentListingCore).toHaveBeenCalledWith(CTX, SESSION_ID, LISTING_ID)
  })

  it('401 without a token; 400 for a bad session id, body or listingId; core never called', async () => {
    await expectError(await present(req('POST', { listingId: LISTING_ID }, ''), sessionParams()), 401, 'unauthenticated')
    signedIn()
    await expectError(await present(req('POST', { listingId: LISTING_ID }), sessionParams('nope')), 400, 'invalid', 'Invalid sessionId.')
    signedIn()
    await expectError(await present(req('POST', 'not json'), sessionParams()), 400, 'invalid')
    signedIn()
    await expectError(await present(req('POST', { listingId: 'nope' }), sessionParams()), 400, 'invalid')
    signedIn()
    await expectError(await present(req('POST', {}), sessionParams()), 400, 'invalid')
    expect(presentListingCore).not.toHaveBeenCalled()
  })

  it.each([
    ['Only suppliers can present listings.', 403, 'forbidden'],
    ['Your supplier account must be verified before presenting a listing.', 403, 'forbidden'],
    [PRESENT_REFUSED_MESSAGE, 409, 'conflict'],
  ])('core failure "%s" → %i %s', async (message, status, code) => {
    signedIn()
    vi.mocked(presentListingCore).mockResolvedValue({ success: false, error: message })

    await expectError(await present(req('POST', { listingId: LISTING_ID }), sessionParams()), status, code, message)
  })
})

describe('/api/mobile/live-sessions/:id/upcoming/:listingId (tells the room)', () => {
  it('POST adds: 201 { selected: true }', async () => {
    signedIn()
    vi.mocked(selectListingCore).mockResolvedValue({ success: true })

    const response = await addUpcoming(req('POST'), upcomingParams())

    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ selected: true })
    expect(selectListingCore).toHaveBeenCalledWith(CTX, SESSION_ID, LISTING_ID)
  })

  it('POST refused (not yours, not Published, already selected) → 409', async () => {
    signedIn()
    vi.mocked(selectListingCore).mockResolvedValue({ success: false, error: SELECT_REFUSED_MESSAGE })

    await expectError(await addUpcoming(req('POST'), upcomingParams()), 409, 'conflict', SELECT_REFUSED_MESSAGE)
  })

  it('DELETE removes: 200 { selected: false }; a failure is a 500', async () => {
    signedIn()
    vi.mocked(deselectListingCore).mockResolvedValue({ success: true })
    const response = await removeUpcoming(req('DELETE'), upcomingParams())
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ selected: false })
    expect(deselectListingCore).toHaveBeenCalledWith(CTX, SESSION_ID, LISTING_ID)

    signedIn()
    vi.mocked(deselectListingCore).mockResolvedValue({ success: false, error: DESELECT_FAILED_MESSAGE })
    await expectError(await removeUpcoming(req('DELETE'), upcomingParams()), 500, 'internal', DESELECT_FAILED_MESSAGE)
  })

  it.each([
    ['POST', addUpcoming],
    ['DELETE', removeUpcoming],
  ] as const)('%s: 401 without a token, 400 for bad ids; core never called', async (method, handler) => {
    await expectError(await handler(req(method, undefined, ''), upcomingParams()), 401, 'unauthenticated')
    signedIn()
    await expectError(await handler(req(method), upcomingParams('nope')), 400, 'invalid', 'Invalid sessionId.')
    signedIn()
    await expectError(await handler(req(method), upcomingParams(SESSION_ID, 'nope')), 400, 'invalid', 'Invalid listingId.')
    expect(selectListingCore).not.toHaveBeenCalled()
    expect(deselectListingCore).not.toHaveBeenCalled()
  })
})

describe('GET /api/mobile/live-sessions/viewer-counts (public, cached)', () => {
  const get = (query: string) => viewerCounts(req('GET', undefined, '', `http://x/api/mobile/live-sessions/viewer-counts${query}`))

  it('200 { counts } from the shared cache; no token needed', async () => {
    vi.mocked(getCachedRoomViewerCounts).mockResolvedValue({ [SESSION_ID]: 12 })

    const response = await get(`?ids=${SESSION_ID},${LISTING_ID.toUpperCase()}`)

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ counts: { [SESSION_ID]: 12 } })
    expect(getCachedRoomViewerCounts).toHaveBeenCalledWith([SESSION_ID, LISTING_ID])
    expect(getBearerContext).not.toHaveBeenCalled()
  })

  it.each([
    ['no ids', ''],
    ['empty', '?ids='],
    ['not an id', `?ids=${SESSION_ID},nope`],
    ['more than 100', `?ids=${Array.from({ length: 101 }, () => SESSION_ID).join(',')}`],
  ])('400 for %s; the rooms are never asked', async (_name, query) => {
    await expectError(await get(query), 400, 'invalid')
    expect(getCachedRoomViewerCounts).not.toHaveBeenCalled()
  })
})
