import { describe, it, expect, vi, beforeEach } from 'vitest'

const { createServerClient, getProfileById } = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  getProfileById: vi.fn(),
}))

vi.mock('@supabase/ssr', () => ({ createServerClient }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById }))

import { NextRequest } from 'next/server'
import { getSessionUserId } from './session-user'
import { updateSession } from './middleware'

function authClient(claimsResult: { data: unknown; error: unknown }) {
  return {
    auth: {
      getClaims: vi.fn().mockResolvedValue(claimsResult),
      // Present so a test can prove it is never needed.
      getUser: vi.fn(),
    },
  }
}

const signedIn = (sub = 'user-1') => authClient({ data: { claims: { sub } }, error: null })
const signedOut = () => authClient({ data: null, error: null })

describe('getSessionUserId', () => {
  it('returns the signed-in user id from the verified token claims', async () => {
    const client = signedIn('user-42')

    expect(await getSessionUserId(client as never)).toBe('user-42')
    expect(client.auth.getUser).not.toHaveBeenCalled()
  })

  it('no session: null', async () => {
    expect(await getSessionUserId(signedOut() as never)).toBeNull()
  })

  it('invalid, tampered or expired-and-unrefreshable token (getClaims error): null', async () => {
    const client = authClient({ data: null, error: new Error('invalid JWT signature') })

    expect(await getSessionUserId(client as never)).toBeNull()
  })

  it('claims without a subject: null, never an empty id', async () => {
    const client = authClient({ data: { claims: {} }, error: null })

    expect(await getSessionUserId(client as never)).toBeNull()
  })
})

describe('updateSession (middleware) — local session check', () => {
  beforeEach(() => {
    createServerClient.mockReset()
    getProfileById.mockReset()
  })

  const run = (path: string) => updateSession(new NextRequest(`http://localhost${path}`))

  it('a public page never calls Supabase Auth (getUser), only the local check', async () => {
    const client = signedIn()
    createServerClient.mockReturnValue(client)

    const response = await run('/listings')

    expect(client.auth.getClaims).toHaveBeenCalledTimes(1)
    expect(client.auth.getClaims).toHaveBeenCalledWith(undefined, { keys: [] })
    expect(client.auth.getUser).not.toHaveBeenCalled()
    expect(response.headers.get('location')).toBeNull()
  })

  it('a protected page while signed out redirects to sign-in', async () => {
    createServerClient.mockReturnValue(signedOut())

    const response = await run('/supplier/listings')

    expect(new URL(response.headers.get('location')!).pathname).toBe('/sign-in')
    expect(getProfileById).not.toHaveBeenCalled()
  })

  it('a protected page loads the profile of the user in the verified claims', async () => {
    const client = signedIn('supplier-9')
    createServerClient.mockReturnValue(client)
    getProfileById.mockResolvedValue({ id: 'supplier-9', role: 'supplier', supplier_verification_status: 'Verified' })

    const response = await run('/supplier/listings')

    expect(getProfileById).toHaveBeenCalledWith(client, 'supplier-9')
    expect(response.headers.get('location')).toBeNull()
  })

  it('the wrong role on a protected page is redirected away, as before', async () => {
    createServerClient.mockReturnValue(signedIn('buyer-1'))
    getProfileById.mockResolvedValue({ id: 'buyer-1', role: 'reseller', supplier_verification_status: 'NotApplied' })

    const response = await run('/supplier/listings')

    expect(response.headers.get('location')).not.toBeNull()
    expect(new URL(response.headers.get('location')!).pathname).not.toMatch(/^\/supplier/)
  })
})
