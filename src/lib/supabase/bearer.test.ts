import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { createSupabaseClient, createServerClient, cookieStore } = vi.hoisted(() => ({
  createSupabaseClient: vi.fn(),
  createServerClient: vi.fn(),
  cookieStore: { getAll: vi.fn().mockReturnValue([]), set: vi.fn() },
}))

vi.mock('@supabase/supabase-js', () => ({ createClient: createSupabaseClient }))
vi.mock('@supabase/ssr', () => ({ createServerClient }))
vi.mock('next/headers', () => ({ cookies: vi.fn().mockResolvedValue(cookieStore) }))

import { getBearerContext } from './bearer'
import { createClient as createCookieClient } from './server'

const URL = 'https://project.supabase.co'
const ANON_KEY = 'anon-key'
const SERVICE_ROLE_KEY = 'service-role-key'

function mockClient(result: { data: { user: unknown }; error: unknown }) {
  const client = { auth: { getUser: vi.fn().mockResolvedValue(result) } }
  createSupabaseClient.mockReturnValue(client)
  return client
}

function request(authorization?: string) {
  return new Request('http://x/api/mobile/test', {
    headers: authorization === undefined ? {} : { authorization },
  })
}

async function expectUnauthorized(result: Awaited<ReturnType<typeof getBearerContext>>, reason: string) {
  expect(result.ok).toBe(false)
  if (result.ok) return
  expect(result.reason).toBe(reason)
  expect(result.response.status).toBe(401)
  expect(result.response.headers.get('WWW-Authenticate')).toBe('Bearer')
  expect(result.response.headers.get('Cache-Control')).toBe('no-store')
  expect(await result.response.json()).toEqual({
    error: { code: 'unauthenticated', message: expect.any(String) },
  })
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', URL)
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', ANON_KEY)
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', SERVICE_ROLE_KEY)
  createSupabaseClient.mockReset()
  createServerClient.mockReset()
})

afterEach(() => vi.unstubAllEnvs())

describe('getBearerContext: header parsing', () => {
  it.each([
    ['missing Authorization header', undefined],
    ['wrong scheme', 'Basic dXNlcjpwYXNz'],
    ['lowercase scheme', 'bearer token-123'],
    ['no token', 'Bearer'],
    ['empty token', 'Bearer '],
    ['whitespace token', 'Bearer    '],
    ['extra part', 'Bearer token-123 extra'],
    ['double space', 'Bearer  token-123'],
    ['token only', 'token-123'],
  ])('%s: 401 without creating a client or calling Supabase', async (_label, header) => {
    await expectUnauthorized(await getBearerContext(request(header)), 'missing_token')
    expect(createSupabaseClient).not.toHaveBeenCalled()
  })
})

describe('getBearerContext: token validation', () => {
  it('valid token: returns the token-scoped client and the Auth-validated user', async () => {
    const user = { id: 'user-1', email: 'a@example.com' }
    const client = mockClient({ data: { user }, error: null })

    const result = await getBearerContext(request('Bearer token-123'))

    expect(result).toEqual({ ok: true, ctx: { supabase: client, user } })
    expect(client.auth.getUser).toHaveBeenCalledWith('token-123')
  })

  it('creates the client with the anon key, the caller token and no session handling', async () => {
    mockClient({ data: { user: { id: 'user-1' } }, error: null })

    await getBearerContext(request('Bearer token-123'))

    expect(createSupabaseClient).toHaveBeenCalledTimes(1)
    expect(createSupabaseClient).toHaveBeenCalledWith(URL, ANON_KEY, {
      global: { headers: { Authorization: 'Bearer token-123' } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    expect(JSON.stringify(createSupabaseClient.mock.calls)).not.toContain(SERVICE_ROLE_KEY)
  })

  it('creates a new client per request (never shares one token across callers)', async () => {
    mockClient({ data: { user: { id: 'user-1' } }, error: null })

    await getBearerContext(request('Bearer token-a'))
    await getBearerContext(request('Bearer token-b'))

    expect(createSupabaseClient).toHaveBeenCalledTimes(2)
    expect(createSupabaseClient.mock.calls[1][2].global.headers.Authorization).toBe('Bearer token-b')
  })

  it('invalid or expired token (Auth rejects it): 401', async () => {
    const client = mockClient({
      data: { user: null },
      error: { name: 'AuthApiError', status: 401, message: 'invalid JWT: token is expired' },
    })

    await expectUnauthorized(await getBearerContext(request('Bearer expired-token')), 'invalid_token')
    expect(client.auth.getUser).toHaveBeenCalledWith('expired-token')
  })

  it('Supabase returns an error: 401, even if a user is also present', async () => {
    mockClient({ data: { user: { id: 'user-1' } }, error: { name: 'AuthSessionMissingError', status: 400 } })

    await expectUnauthorized(await getBearerContext(request('Bearer token-123')), 'invalid_token')
  })

  it('Supabase returns no user and no error: 401', async () => {
    mockClient({ data: { user: null }, error: null })

    await expectUnauthorized(await getBearerContext(request('Bearer token-123')), 'invalid_token')
  })
})

describe('existing cookie client (./server) is unchanged', () => {
  it('still uses @supabase/ssr with the anon key and request cookies, not the bearer client', async () => {
    createServerClient.mockReturnValue({})

    await createCookieClient()

    expect(createServerClient).toHaveBeenCalledWith(URL, ANON_KEY, {
      cookies: { getAll: expect.any(Function), setAll: expect.any(Function) },
    })
    expect(createSupabaseClient).not.toHaveBeenCalled()
  })
})
