import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { getSessionUserId, KEYS_FIRST_LOAD_RETRY_MS, KEYS_REFRESH_MS, KEYS_RETRY_PAUSE_MS, resetSigningKeys, signingKeys } from './session-user'

const KEY = { kid: 'k1', kty: 'EC', alg: 'ES256' }
const jwksResponse = (keys: unknown[] = [KEY]) => new Response(JSON.stringify({ keys }), { status: 200 })
const fetchMock = vi.fn()

beforeEach(() => {
  resetSigningKeys()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.useFakeTimers({ now: Date.parse('2026-11-20T10:00:00Z'), toFake: ['Date'] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('signing keys: loaded once, shared, never a pile-up', () => {
  it('100 requests at a cold start make one fetch, with a timeout, and all get the keys', async () => {
    let resolve!: (r: Response) => void
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)))
    const all = Array.from({ length: 100 }, () => signingKeys())
    resolve(jwksResponse())
    expect((await Promise.all(all)).every((k) => k?.[0]?.kid === 'k1')).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/auth\/v1\/\.well-known\/jwks\.json$/)
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })

  it('within 10 minutes: no fetch at all', async () => {
    fetchMock.mockResolvedValue(jwksResponse())
    await signingKeys()
    vi.setSystemTime(Date.now() + KEYS_REFRESH_MS - 1000)
    await signingKeys()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('older than 10 minutes: the current keys are used at once while one refresh runs', async () => {
    fetchMock.mockResolvedValueOnce(jwksResponse())
    await signingKeys()
    vi.setSystemTime(Date.now() + KEYS_REFRESH_MS + 1)
    fetchMock.mockReturnValue(new Promise(() => {})) // Supabase hanging
    const results = await Promise.all(Array.from({ length: 50 }, () => signingKeys()))
    expect(results.every((k) => k?.[0]?.kid === 'k1')).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('a failed refresh keeps the last keys and waits 30 s before trying again', async () => {
    fetchMock.mockResolvedValueOnce(jwksResponse())
    await signingKeys()
    vi.setSystemTime(Date.now() + KEYS_REFRESH_MS + 1)
    fetchMock.mockResolvedValue(new Response('', { status: 522 }))
    await signingKeys()
    await new Promise((r) => setTimeout(r, 0))
    for (let i = 0; i < 20; i++) expect((await signingKeys())?.[0]?.kid).toBe('k1')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    vi.setSystemTime(Date.now() + KEYS_RETRY_PAUSE_MS + 1)
    await signingKeys()
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('never loaded and Supabase unreachable: signed out at once, not hanging; no retry storm', async () => {
    fetchMock.mockRejectedValue(new Error('timeout'))
    const getClaims = vi.fn()
    expect(await getSessionUserId({ auth: { getClaims } } as never)).toBeNull()
    expect(getClaims).not.toHaveBeenCalled()
    await getSessionUserId({ auth: { getClaims } } as never)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    // A fresh server retries soon, not after 30 s.
    vi.setSystemTime(Date.now() + KEYS_FIRST_LOAD_RETRY_MS + 1)
    fetchMock.mockResolvedValue(jwksResponse())
    getClaims.mockResolvedValue({ data: { claims: { sub: 'u1' } }, error: null })
    expect(await getSessionUserId({ auth: { getClaims } } as never)).toBe('u1')
  })

  it('getClaims is given the keys, so supabase-js does not fetch them itself', async () => {
    fetchMock.mockResolvedValue(jwksResponse())
    const getClaims = vi.fn().mockResolvedValue({ data: { claims: { sub: 'u1' } }, error: null })
    expect(await getSessionUserId({ auth: { getClaims } } as never)).toBe('u1')
    expect(getClaims).toHaveBeenCalledWith(undefined, { keys: [KEY] })
  })

  it('a project still on a legacy symmetric key (empty key list) is a valid, loaded state', async () => {
    fetchMock.mockResolvedValue(jwksResponse([]))
    expect(await signingKeys()).toEqual([])
    await signingKeys()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
