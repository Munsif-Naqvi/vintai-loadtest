import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { signUp } from '../actions/sign-up'

function makeFormData(overrides: Record<string, string> = {}) {
  const formData = new FormData()
  const defaults = {
    email: 'buyer@example.com',
    password: 'password123',
    role: 'Reseller',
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
        options: { data: { role: 'Reseller', display_name: 'Jane Reseller' } },
      })
    )
  })

  it('trims surrounding whitespace before storing', async () => {
    const signUpSpy = vi.fn().mockResolvedValue({ data: { session: { id: 's1' } }, error: null })
    vi.mocked(createClient).mockResolvedValue({ auth: { signUp: signUpSpy } } as any)

    await signUp(null, makeFormData({ displayName: '  Jane Reseller  ' }))

    expect(signUpSpy).toHaveBeenCalledWith(
      expect.objectContaining({ options: { data: { role: 'Reseller', display_name: 'Jane Reseller' } } })
    )
  })
})