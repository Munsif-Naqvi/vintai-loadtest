import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { signUp } from '../actions/sign-up'

function makeFormData(overrides: Record<string, string> = {}) {
  const formData = new FormData()
  const defaults = {
    email: 'buyer@example.com',
    password: 'password123',
    role: 'reseller',
    displayName: 'Jane Reseller',
  }
  for (const [key, value] of Object.entries({ ...defaults, ...overrides })) {
    formData.set(key, value)
  }
  return formData
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
})

describe('signUp — display name required at signup', () => {
  it('rejects signup with no display name at all', async () => {
    const formData = new FormData()
    formData.set('email', 'buyer@example.com')
    formData.set('password', 'password123')
    formData.set('role', 'Reseller')
    // displayName intentionally omitted

    const result = await signUp(null, formData)

    expect(result.success).toBe(false)
  })

  it('rejects an empty/whitespace-only display name', async () => {
    const result = await signUp(null, makeFormData({ displayName: '   ' }))
    expect(result.success).toBe(false)
  })

  it('rejects a display name over 80 characters (matches the DB constraint exactly)', async () => {
    const result = await signUp(null, makeFormData({ displayName: 'a'.repeat(81) }))
    expect(result.success).toBe(false)
  })

  it('a valid display name is passed through to Supabase Auth as display_name metadata, read by the trigger', async () => {
    const signUpSpy = vi.fn().mockResolvedValue({ data: { session: { id: 's1' } }, error: null })
    vi.mocked(createClient).mockResolvedValue({ auth: { signUp: signUpSpy } } as any)

    const result = await signUp(null, makeFormData({ displayName: 'Jane Reseller' }))

    expect(result.success).toBe(true)
    expect(signUpSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        options: { data: { role: 'reseller', display_name: 'Jane Reseller' } },
      })
    )
  })

  it('trims surrounding whitespace before storing', async () => {
    const signUpSpy = vi.fn().mockResolvedValue({ data: { session: { id: 's1' } }, error: null })
    vi.mocked(createClient).mockResolvedValue({ auth: { signUp: signUpSpy } } as any)

    await signUp(null, makeFormData({ displayName: '  Jane Reseller  ' }))

    expect(signUpSpy).toHaveBeenCalledWith(
      expect.objectContaining({ options: { data: { role: 'reseller', display_name: 'Jane Reseller' } } })
    )
  })
})

describe('signUp — Refinement 8 (2026-08-28): existing-account handling, role-blind', () => {
  it('Confirm email disabled: GoTrue error code user_already_exists produces the generic existing-account result', async () => {
    const signUpSpy = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'User already registered', code: 'user_already_exists' },
    })
    vi.mocked(createClient).mockResolvedValue({ auth: { signUp: signUpSpy } } as any)

    const result = await signUp(null, makeFormData())

    expect(result).toEqual({
      success: false,
      error: 'An account with this email already exists. Sign in instead.',
      accountExists: true,
    })
  })

  it('Confirm email disabled: GoTrue error code email_exists also produces the generic existing-account result', async () => {
    const signUpSpy = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Email already exists', code: 'email_exists' },
    })
    vi.mocked(createClient).mockResolvedValue({ auth: { signUp: signUpSpy } } as any)

    const result = await signUp(null, makeFormData())

    expect(result.success).toBe(false)
    expect(result as { accountExists?: boolean }).toMatchObject({ accountExists: true })
  })

  it('Confirm email enabled: an existing confirmed user produces an obfuscated success with an empty identities array — still reported as the generic existing-account result, not a fake success', async () => {
    const signUpSpy = vi.fn().mockResolvedValue({
      data: {
        user: { id: 'existing-user-id', email: 'buyer@example.com', identities: [] },
        session: null,
      },
      error: null,
    })
    vi.mocked(createClient).mockResolvedValue({ auth: { signUp: signUpSpy } } as any)

    const result = await signUp(null, makeFormData())

    expect(result).toEqual({
      success: false,
      error: 'An account with this email already exists. Sign in instead.',
      accountExists: true,
    })
  })

  it('a genuinely new signup (non-empty identities) still succeeds normally', async () => {
    const signUpSpy = vi.fn().mockResolvedValue({
      data: {
        user: { id: 'new-user-id', email: 'newbuyer@example.com', identities: [{ id: 'identity-1' }] },
        session: null,
      },
      error: null,
    })
    vi.mocked(createClient).mockResolvedValue({ auth: { signUp: signUpSpy } } as any)

    const result = await signUp(null, makeFormData({ email: 'newbuyer@example.com' }))

    expect(result).toEqual({ success: true, requiresEmailVerification: true })
  })

  it('an unrelated signup error (e.g. weak password) is NOT treated as an existing account', async () => {
    const signUpSpy = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Password is too weak', code: 'weak_password' },
    })
    vi.mocked(createClient).mockResolvedValue({ auth: { signUp: signUpSpy } } as any)

    const result = await signUp(null, makeFormData())

    expect(result).toEqual({ success: false, error: 'Password is too weak' })
  })

  it('the existing-account message never mentions a role', async () => {
    const signUpSpy = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'User already registered', code: 'user_already_exists' },
    })
    vi.mocked(createClient).mockResolvedValue({ auth: { signUp: signUpSpy } } as any)

    const supplierResult = await signUp(null, makeFormData({ role: 'supplier' }))
    const resellerResult = await signUp(null, makeFormData({ role: 'reseller' }))

    expect(supplierResult).toEqual(resellerResult)
    if (!supplierResult.success) {
      expect(supplierResult.error.toLowerCase()).not.toContain('supplier')
      expect(supplierResult.error.toLowerCase()).not.toContain('reseller')
    }
  })
})