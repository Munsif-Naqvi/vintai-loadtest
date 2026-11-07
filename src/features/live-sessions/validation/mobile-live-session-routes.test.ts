import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/bearer', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/supabase/bearer')>()
  return { getBearerContext: vi.fn(real.getBearerContext) }
})
vi.mock('@/features/live-sessions/server/go-live-now-core', () => ({ goLiveNowCore: vi.fn() }))
vi.mock('@/features/live-sessions/server/start-live-session-core', () => ({ startLiveSessionCore: vi.fn() }))
vi.mock('@/features/live-sessions/server/broadcast-connection-core', () => ({ getBroadcastConnectionCore: vi.fn() }))
vi.mock('@/features/live-sessions/server/record-heartbeat-core', () => ({ recordBroadcastHeartbeat: vi.fn() }))
vi.mock('@/features/live-sessions/server/extend-startup-core', () => ({ extendStartup: vi.fn() }))
vi.mock('@/features/live-sessions/server/session-timing-core', () => ({ getLiveSessionTiming: vi.fn() }))
vi.mock('@/features/live-sessions/server/end-live-session-core', () => ({ endLiveSessionCore: vi.fn() }))
vi.mock('@/features/live-sessions/server/expire-live-session-core', () => ({ expireLiveSessionCore: vi.fn() }))

import { getBearerContext } from '../../../lib/supabase/bearer'
import { goLiveNowCore } from '../server/go-live-now-core'
import { startLiveSessionCore } from '../server/start-live-session-core'
import { getBroadcastConnectionCore } from '../server/broadcast-connection-core'
import { recordBroadcastHeartbeat } from '../server/record-heartbeat-core'
import { extendStartup } from '../server/extend-startup-core'
import { getLiveSessionTiming } from '../server/session-timing-core'
import { endLiveSessionCore } from '../server/end-live-session-core'
import { expireLiveSessionCore } from '../server/expire-live-session-core'
import { POST as goLive } from '../../../app/api/mobile/live-sessions/route'
import { POST as start } from '../../../app/api/mobile/live-sessions/[sessionId]/start/route'
import { POST as publishCredentials } from '../../../app/api/mobile/live-sessions/[sessionId]/publish-credentials/route'
import { POST as heartbeat } from '../../../app/api/mobile/live-sessions/[sessionId]/heartbeat/route'
import { POST as startupExtension } from '../../../app/api/mobile/live-sessions/[sessionId]/startup-extension/route'
import { GET as timing } from '../../../app/api/mobile/live-sessions/[sessionId]/timing/route'
import { POST as end } from '../../../app/api/mobile/live-sessions/[sessionId]/end/route'
import { POST as expire } from '../../../app/api/mobile/live-sessions/[sessionId]/expire/route'

const SESSION_ID = '11111111-1111-4111-8111-111111111111'
const CTX = { supabase: { marker: 'bearer-client' }, user: { id: 'supplier-1' } }
const INGEST = { rtmpsUrl: 'rtmps://x', rtmpsStreamKey: 'rtmps-SECRET', rtmpUrl: 'rtmp://x', rtmpStreamKey: 'rtmp-SECRET', webRtcPublishUrl: 'https://whip' }

const req = (method = 'POST', body?: unknown, auth = 'Bearer token-1') =>
  new Request('http://x/api/mobile', {
    method,
    headers: { ...(auth ? { authorization: auth } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
const params = (sessionId = SESSION_ID) => ({ params: Promise.resolve({ sessionId }) })

function signedIn() {
  vi.mocked(getBearerContext).mockResolvedValueOnce({ ok: true, ctx: CTX } as never)
}

async function expectError(response: Response, status: number, code: string, message?: string) {
  expect(response.status).toBe(status)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  const body = await response.json()
  expect(body.error).toEqual({ code, message: message ?? expect.any(String) })
  return body
}

beforeEach(() => {
  vi.clearAllMocks()
})

// Every protected route, without a token, is a 401 from the real Bearer
// helper and never reaches its core.
describe('mobile live-session routes: authentication and path ids', () => {
  type Handler = (request: Request, p: ReturnType<typeof params>) => Promise<Response>
  const idRoutes: Array<[string, Handler, 'GET' | 'POST', ReturnType<typeof vi.fn>]> = [
    ['POST /:id/start', start, 'POST', vi.mocked(startLiveSessionCore)],
    ['POST /:id/publish-credentials', publishCredentials, 'POST', vi.mocked(getBroadcastConnectionCore)],
    ['POST /:id/heartbeat', heartbeat, 'POST', vi.mocked(recordBroadcastHeartbeat)],
    ['POST /:id/startup-extension', startupExtension, 'POST', vi.mocked(extendStartup)],
    ['GET /:id/timing', timing, 'GET', vi.mocked(getLiveSessionTiming)],
    ['POST /:id/end', end, 'POST', vi.mocked(endLiveSessionCore)],
    ['POST /:id/expire', expire, 'POST', vi.mocked(expireLiveSessionCore)],
  ]

  it('POST /live-sessions: 401 without a Bearer token, core not called', async () => {
    const response = await goLive(req('POST', { title: 'x' }, ''))

    await expectError(response, 401, 'unauthenticated')
    expect(response.headers.get('WWW-Authenticate')).toBe('Bearer')
    expect(goLiveNowCore).not.toHaveBeenCalled()
  })

  it.each(idRoutes)('%s: 401 without a Bearer token, core not called', async (_name, handler, method, core) => {
    const response = await handler(req(method, undefined, ''), params())

    await expectError(response, 401, 'unauthenticated')
    expect(response.headers.get('WWW-Authenticate')).toBe('Bearer')
    expect(core).not.toHaveBeenCalled()
  })

  it.each(idRoutes)('%s: 401 for a non-Bearer scheme, core not called', async (_name, handler, method, core) => {
    await expectError(await handler(req(method, undefined, 'Basic abc'), params()), 401, 'unauthenticated')
    expect(core).not.toHaveBeenCalled()
  })

  it.each(idRoutes)('%s: 400 for a malformed session id, core not called', async (_name, handler, method, core) => {
    signedIn()

    await expectError(await handler(req(method), params('not-a-uuid')), 400, 'invalid', 'Invalid sessionId.')
    expect(core).not.toHaveBeenCalled()
  })
})

describe('POST /api/mobile/live-sessions (go live now)', () => {
  it('201 with only the session id; the core gets the Bearer context and the title; no RTMP credentials', async () => {
    signedIn()
    vi.mocked(goLiveNowCore).mockResolvedValue({ success: true, sessionId: 'session-new', ingest: INGEST })

    const response = await goLive(req('POST', { title: 'Friday Drop', supplierId: 'someone-else' }))

    expect(response.status).toBe(201)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ sessionId: 'session-new' })
    expect(goLiveNowCore).toHaveBeenCalledWith(CTX, { title: 'Friday Drop' })
  })

  it('never serializes ingest credentials', async () => {
    signedIn()
    vi.mocked(goLiveNowCore).mockResolvedValue({ success: true, sessionId: 'session-new', ingest: INGEST })

    const text = await (await goLive(req('POST', { title: 'x' }))).text()

    expect(text).not.toMatch(/rtmp|SECRET|whip/i)
  })

  it.each([
    ['not JSON', 'not json'],
    ['a JSON array', '[]'],
    ['JSON null', 'null'],
  ])('400 for a body that is %s, core not called', async (_name, body) => {
    signedIn()

    await expectError(await goLive(req('POST', body)), 400, 'invalid')
    expect(goLiveNowCore).not.toHaveBeenCalled()
  })

  it.each([
    ['Title is required.', 400, 'invalid'],
    ['Only suppliers can go live.', 403, 'forbidden'],
    ['Your supplier account must be verified before going live.', 403, 'forbidden'],
    ['No business profile found for this account.', 403, 'forbidden'],
    ['You need at least one published listing before you can go live.', 403, 'forbidden'],
    ['The live broadcast could not be created. Please try again.', 502, 'upstream'],
    ['The live session could not be created.', 500, 'internal'],
  ])('core failure "%s" → %i %s', async (message, status, code) => {
    signedIn()
    vi.mocked(goLiveNowCore).mockResolvedValue({ success: false, error: message })

    await expectError(await goLive(req('POST', { title: 'x' })), status, code, message)
  })
})

describe('POST /api/mobile/live-sessions/:id/start', () => {
  it('200 with only the session id; the core gets the context and the path id', async () => {
    signedIn()
    vi.mocked(startLiveSessionCore).mockResolvedValue({ success: true, sessionId: SESSION_ID, ingest: INGEST })

    const response = await start(req(), params())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ sessionId: SESSION_ID })
    expect(startLiveSessionCore).toHaveBeenCalledWith(CTX, SESSION_ID)
  })

  it.each([
    ['Your supplier account must be verified before starting a live session.', 403, 'forbidden'],
    ['You need at least one published listing before you can go live.', 403, 'forbidden'],
    ['This live session does not exist, or does not belong to you.', 404, 'not_found'],
    ['This live session is not Scheduled (current status: Live).', 409, 'conflict'],
    ['This live session is outside its 12-hour start window.', 409, 'conflict'],
    [
      'This live session could not be started. It may not exist, may not belong to you, may not currently be scheduled, or may be outside its 12-hour start window.',
      409,
      'conflict',
    ],
    ['The live broadcast could not be created. Please try again.', 502, 'upstream'],
  ])('core failure "%s" → %i %s', async (message, status, code) => {
    signedIn()
    vi.mocked(startLiveSessionCore).mockResolvedValue({ success: false, error: message })

    await expectError(await start(req(), params()), status, code, message)
  })
})

describe('POST /api/mobile/live-sessions/:id/publish-credentials', () => {
  it('200 with only the WHIP URL', async () => {
    signedIn()
    vi.mocked(getBroadcastConnectionCore).mockResolvedValue({ success: true, webRtcPublishUrl: 'https://whip/secret/webRTC/publish' })

    const response = await publishCredentials(req(), params())

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ whipUrl: 'https://whip/secret/webRTC/publish' })
    expect(getBroadcastConnectionCore).toHaveBeenCalledWith(CTX, SESSION_ID)
  })

  it.each([
    ['Your supplier account must be verified before broadcasting.', 403, 'forbidden'],
    ['This live session does not exist, does not belong to you, or is not currently live.', 404, 'not_found'],
    ['This live session has no associated broadcast.', 409, 'conflict'],
    ['Browser broadcasting is not available for this session.', 502, 'upstream'],
    ['Broadcast connection details could not be retrieved right now. Please try again.', 502, 'upstream'],
  ])('core failure "%s" → %i %s', async (message, status, code) => {
    signedIn()
    vi.mocked(getBroadcastConnectionCore).mockResolvedValue({ success: false, error: message })

    await expectError(await publishCredentials(req(), params()), status, code, message)
  })
})

describe('POST /api/mobile/live-sessions/:id/heartbeat', () => {
  it('recorded → 200 with the server timing (same body as the web route)', async () => {
    signedIn()
    vi.mocked(recordBroadcastHeartbeat).mockResolvedValue({ status: 'recorded', broadcastStartedAt: 's', broadcastLastSeenAt: 'l', serverNow: 'n' })

    const response = await heartbeat(req(), params())

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ active: true, recorded: true, broadcastStartedAt: 's', broadcastLastSeenAt: 'l', serverNow: 'n' })
    expect(recordBroadcastHeartbeat).toHaveBeenCalledWith(CTX, SESSION_ID)
  })

  it('inactive (over, not owned, not Live or past a deadline) → 409 { active: false }', async () => {
    signedIn()
    vi.mocked(recordBroadcastHeartbeat).mockResolvedValue({ status: 'inactive' })

    const response = await heartbeat(req(), params())

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ active: false })
  })

  it('unavailable (RPC error) → 503 { active: true, recorded: false }', async () => {
    signedIn()
    vi.mocked(recordBroadcastHeartbeat).mockResolvedValue({ status: 'unavailable' })

    const response = await heartbeat(req(), params())

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ active: true, recorded: false })
  })
})

describe('POST /api/mobile/live-sessions/:id/startup-extension', () => {
  const STATE = { status: 'Live' as const, startedAt: 'a', broadcastStartedAt: null, startupExtendedAt: 'b', serverNow: 'n' }

  it('granted → 200 with the authoritative state', async () => {
    signedIn()
    vi.mocked(extendStartup).mockResolvedValue({ success: true, state: STATE })

    const response = await startupExtension(req(), params())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ success: true, state: STATE })
    expect(extendStartup).toHaveBeenCalledWith(CTX, SESSION_ID)
  })

  it.each(['already_extended', 'broadcasting', 'expired', 'not_live'] as const)('refused (%s) → 409 with reason and state', async (reason) => {
    signedIn()
    vi.mocked(extendStartup).mockResolvedValue({ success: false, reason, error: 'msg', state: STATE })

    const response = await startupExtension(req(), params())

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: { code: 'conflict', message: 'msg' }, success: false, reason, state: STATE })
  })

  it('not a verified supplier → 403', async () => {
    signedIn()
    vi.mocked(extendStartup).mockResolvedValue({ success: false, reason: 'unauthorized', error: 'Only verified suppliers can extend the startup window.', state: null })

    await expectError(await startupExtension(req(), params()), 403, 'forbidden')
  })

  it('session missing or not the caller’s → 404', async () => {
    signedIn()
    vi.mocked(extendStartup).mockResolvedValue({ success: false, reason: 'unauthorized', error: 'This live session does not exist, or does not belong to you.', state: null })

    await expectError(await startupExtension(req(), params()), 404, 'not_found')
  })

  it('RPC error → 500', async () => {
    signedIn()
    vi.mocked(extendStartup).mockResolvedValue({ success: false, reason: 'error', error: 'The startup window could not be extended. Please try again.', state: STATE })

    await expectError(await startupExtension(req(), params()), 500, 'internal')
  })
})

describe('GET /api/mobile/live-sessions/:id/timing', () => {
  it('200 with exactly the timing fields (not the session row)', async () => {
    signedIn()
    vi.mocked(getLiveSessionTiming).mockResolvedValue({
      ok: true,
      session: { id: SESSION_ID, title: 'Secret title', status: 'Live', started_at: 'a', ended_at: null, broadcast_started_at: 'b', broadcast_last_seen_at: 'c', startup_extended_at: null },
      timing: { status: 'Live', startedAt: 'a', broadcastStartedAt: 'b', broadcastLastSeenAt: 'c', startupExtendedAt: null, endedAt: null, serverNow: 'n' },
    })

    const response = await timing(req('GET'), params())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'Live', startedAt: 'a', broadcastStartedAt: 'b', broadcastLastSeenAt: 'c', startupExtendedAt: null, endedAt: null, serverNow: 'n' })
    expect(getLiveSessionTiming).toHaveBeenCalledWith(CTX, SESSION_ID)
  })

  it('missing or another supplier’s session → 404', async () => {
    signedIn()
    vi.mocked(getLiveSessionTiming).mockResolvedValue({ ok: false, reason: 'not_found' })

    await expectError(await timing(req('GET'), params()), 404, 'not_found')
  })
})

describe('POST /api/mobile/live-sessions/:id/end', () => {
  it('200 { ended: true }', async () => {
    signedIn()
    vi.mocked(endLiveSessionCore).mockResolvedValue({ success: true })

    const response = await end(req(), params())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ended: true })
    expect(endLiveSessionCore).toHaveBeenCalledWith(CTX, SESSION_ID)
  })

  it('cleanup failure after the end → still 200, with the warning', async () => {
    signedIn()
    vi.mocked(endLiveSessionCore).mockResolvedValue({ success: true, cloudflareCleanupWarning: 'may need manual cleanup' })

    expect(await (await end(req(), params())).json()).toEqual({ ended: true, cloudflareCleanupWarning: 'may need manual cleanup' })
  })

  it.each([
    ['Only suppliers can end live sessions.', 403, 'forbidden'],
    ['Your supplier account must be verified before ending a live session.', 403, 'forbidden'],
    ['This live session could not be ended. It may not exist, may not belong to you, or may not currently be live.', 404, 'not_found'],
    ['This live session could not be ended.', 500, 'internal'],
  ])('core failure "%s" → %i %s', async (message, status, code) => {
    signedIn()
    vi.mocked(endLiveSessionCore).mockResolvedValue({ success: false, error: message })

    await expectError(await end(req(), params()), status, code, message)
  })
})

describe('POST /api/mobile/live-sessions/:id/expire', () => {
  it.each([true, false])('200 { expired: %s }; the core gets only the Bearer client (no role check, the RPC decides)', async (expired) => {
    signedIn()
    vi.mocked(expireLiveSessionCore).mockResolvedValue({ expired })

    const response = await expire(req(), params())

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ expired })
    expect(expireLiveSessionCore).toHaveBeenCalledWith({ supabase: CTX.supabase }, SESSION_ID)
  })
})
