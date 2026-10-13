import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { updateDisplayName } from '../actions/update-display-name'

function makeFormData(displayName: string) {
  const formData = new FormData()
  formData.set('displayName', displayName)
  return formData
}

function makeSupabase(userId: string | null, updateError: unknown = null) {
  const eqSpy = vi.fn().mockResolvedValue({ error: updateError })
  const updateSpy = vi.fn(() => ({ eq: eqSpy }))
  return {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: userId ? { id: userId } : null } }) },
    from: vi.fn(() => ({ update: updateSpy })),
    _update: updateSpy,
    _eq: eqSpy,
  }
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
})

describe('updateDisplayName', () => {
  it('a signed-in user can update their own display name', async () => {
    const supabase = makeSupabase('user-1')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await updateDisplayName(null, makeFormData('New Name'))

    expect(result).toEqual({ success: true })
    expect(supabase._update).toHaveBeenCalledWith({ display_name: 'New Name' })
    // Explicit ownership scoping — defense-in-depth on top of RLS, not
    // the only thing preventing a cross-user update.
    expect(supabase._eq).toHaveBeenCalledWith('id', 'user-1')
  })

  it('rejects when not signed in', async () => {
    const supabase = makeSupabase(null)
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await updateDisplayName(null, makeFormData('New Name'))

    expect(result.success).toBe(false)
    expect(supabase._update).not.toHaveBeenCalled()
  })

  it('rejects an empty display name', async () => {
    const supabase = makeSupabase('user-1')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await updateDisplayName(null, makeFormData(''))

    expect(result.success).toBe(false)
    expect(supabase._update).not.toHaveBeenCalled()
  })

  it('rejects a display name over 80 characters', async () => {
    const supabase = makeSupabase('user-1')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await updateDisplayName(null, makeFormData('a'.repeat(81)))

    expect(result.success).toBe(false)
    expect(supabase._update).not.toHaveBeenCalled()
  })

  it('duplicate display names are allowed — no uniqueness check is ever performed here', async () => {
    // There is no query for "does this display name already exist"
    // anywhere in this function — this test documents that absence:
    // the update always proceeds straight to the .update() call for any
    // validly-shaped name, regardless of whether another user already
    // has it.
    const supabase = makeSupabase('user-1')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await updateDisplayName(null, makeFormData('Common Name'))

    expect(result).toEqual({ success: true })
    expect(supabase.from).toHaveBeenCalledTimes(1)
  })

  it("cannot update another user's row — scoped by the caller's own auth.uid(), never a client-supplied id", async () => {
    // updateDisplayName takes no userId/targetId parameter at all — the
    // ONLY identity it ever uses is the one derived from the caller's
    // own session (auth.getUser()). This test documents that the
    // .eq('id', ...) call always uses that session's id, confirming
    // there is no code path by which a different user's id could be
    // supplied.
    const supabase = makeSupabase('user-1')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    await updateDisplayName(null, makeFormData('New Name'))

    expect(supabase._eq).toHaveBeenCalledWith('id', 'user-1')
    expect(supabase._eq).not.toHaveBeenCalledWith('id', expect.not.stringContaining('user-1'))
  })
})