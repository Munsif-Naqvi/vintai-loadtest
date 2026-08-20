import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { updateListing } from '../actions/update-listing'

function makeFormData(overrides: Record<string, string> = {}) {
  const formData = new FormData()
  const defaults = {
    title: 'Denim Bale',
    description: '',
    brand: 'Levi\'s',
    category: 'Others',
    pieces_per_bale: '50',
    price: '250',
    available_quantity: '5',
    declared_grade: 'A',
  }
  for (const [key, value] of Object.entries({ ...defaults, ...overrides })) {
    formData.set(key, value)
  }
  return formData
}

function makeSupabase(currentStatus: string, updateShouldSucceed = true) {
  const auth = { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'supplier-1' } } }) }

  const selectSingleChain: any = {
    eq: () => selectSingleChain,
    single: () => Promise.resolve({ data: { status: currentStatus }, error: null }),
  }

  const updateCall = vi.fn()
  const updateChain: any = {
    eq: () => updateChain,
    select: () =>
      Promise.resolve(
        updateShouldSucceed
          ? { data: [{ id: 'listing-1' }], error: null }
          : { data: null, error: { message: 'update failed' } }
      ),
  }

  const from = vi.fn(() => ({
    select: () => selectSingleChain,
    update: (payload: unknown) => {
      updateCall(payload)
      return updateChain
    },
  }))

  return { auth, from, updateCall }
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
})

describe('updateListing — auto-sync status with available_quantity (2026-08-19)', () => {
  it('restocking an OutOfStock listing (quantity now > 0) republishes it automatically', async () => {
    const supabase = makeSupabase('OutOfStock')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    await expect(
      updateListing('listing-1', null, makeFormData({ available_quantity: '3' }))
    ).rejects.toThrow('NEXT_REDIRECT')

    const updatePayload = supabase.updateCall.mock.calls[0][0]
    expect(updatePayload.status).toBe('Published')
    expect(updatePayload.available_quantity).toBe(3)
  })

  it('manually zeroing out a Published listing marks it OutOfStock', async () => {
    const supabase = makeSupabase('Published')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    await expect(
      updateListing('listing-1', null, makeFormData({ available_quantity: '0' }))
    ).rejects.toThrow('NEXT_REDIRECT')

    const updatePayload = supabase.updateCall.mock.calls[0][0]
    expect(updatePayload.status).toBe('OutOfStock')
  })

  it('does NOT touch status when editing a Published listing to a nonzero quantity (normal edit, no transition)', async () => {
    const supabase = makeSupabase('Published')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    await expect(
      updateListing('listing-1', null, makeFormData({ available_quantity: '10' }))
    ).rejects.toThrow('NEXT_REDIRECT')

    const updatePayload = supabase.updateCall.mock.calls[0][0]
    expect(updatePayload.status).toBeUndefined()
  })

  it('does NOT resurrect a Draft or Archived listing just because quantity is edited above 0', async () => {
    const supabase = makeSupabase('Draft')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    await expect(
      updateListing('listing-1', null, makeFormData({ available_quantity: '5' }))
    ).rejects.toThrow('NEXT_REDIRECT')

    const updatePayload = supabase.updateCall.mock.calls[0][0]
    expect(updatePayload.status).toBeUndefined()
  })

  it('does NOT flip an Archived listing to OutOfStock just because quantity is edited to 0', async () => {
    const supabase = makeSupabase('Archived')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    await expect(
      updateListing('listing-1', null, makeFormData({ available_quantity: '0' }))
    ).rejects.toThrow('NEXT_REDIRECT')

    const updatePayload = supabase.updateCall.mock.calls[0][0]
    expect(updatePayload.status).toBeUndefined()
  })

  it('rejects when the listing does not exist or is not owned by the caller, before attempting any update', async () => {
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'supplier-1' } } }) },
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              single: () => Promise.resolve({ data: null, error: { message: 'not found' } }),
            }),
          }),
        }),
      })),
    }
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await updateListing('listing-1', null, makeFormData())

    expect(result).toEqual({
      success: false,
      error: 'Listing not found, or you do not have permission to edit it.',
    })
  })
})