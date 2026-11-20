import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { RoomEvent } from '../../../live-rooms/src/protocol'

const SESSION = '5b0b6b9e-2f0e-4f6b-9d8e-0c7c2b9a1e11'
const EVENT: RoomEvent = { type: 'session_ended', at: '2026-11-18T12:00:00.000Z' }

let fetchMock: ReturnType<typeof vi.fn>

async function loadClient() {
  vi.resetModules()
  return import('./client')
}

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubEnv('LIVE_ROOMS_URL', 'https://rooms.example.workers.dev/')
  vi.stubEnv('LIVE_ROOMS_PUBLISH_SECRET', 's3cret')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

describe('publishRoomEvent', () => {
  it('posts the event once to the session\'s room, with the secret', async () => {
    fetchMock.mockResolvedValue(ok({ ok: true, version: 3, viewerCount: 12, applied: true }))
    const { publishRoomEvent } = await loadClient()

    const result = await publishRoomEvent(SESSION, EVENT)

    expect(result).toEqual({ ok: true, version: 3, viewerCount: 12, applied: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`https://rooms.example.workers.dev/rooms/${SESSION}/events`)
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer s3cret', 'content-type': 'application/json' })
    expect(JSON.parse(init.body)).toEqual(EVENT)
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('switched off when not configured: no request, one warning, null', async () => {
    vi.stubEnv('LIVE_ROOMS_URL', '')
    const { publishRoomEvent } = await loadClient()

    expect(await publishRoomEvent(SESSION, EVENT)).toBeNull()
    expect(await publishRoomEvent(SESSION, EVENT)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(console.warn).toHaveBeenCalledTimes(1)
  })

  it('a refusal (4xx: wrong secret, bad event) is not retried', async () => {
    fetchMock.mockResolvedValue(new Response('{"error":"unauthorized"}', { status: 401 }))
    const { publishRoomEvent } = await loadClient()

    expect(await publishRoomEvent(SESSION, EVENT)).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('a server error or network failure is retried once', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(ok({ ok: true, version: 1, viewerCount: 0, applied: true }))
    const { publishRoomEvent } = await loadClient()
    expect(await publishRoomEvent(SESSION, EVENT)).toMatchObject({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    fetchMock.mockReset()
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(ok({ ok: true }))
    expect(await publishRoomEvent(SESSION, EVENT)).toMatchObject({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('never throws, even when every attempt fails: the supplier\'s action already succeeded', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    const { publishRoomEvent } = await loadClient()

    await expect(publishRoomEvent(SESSION, EVENT)).resolves.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
