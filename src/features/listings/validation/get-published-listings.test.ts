import { describe, it, expect, vi } from 'vitest'
import { getPublishedListings } from '../queries/get-published-listings'

describe('getPublishedListings — widened to include OutOfStock (2026-08-19 UX decision)', () => {
  it('queries for status IN (Published, OutOfStock), not Published alone', async () => {
    const orderSpy = vi.fn().mockResolvedValue({ data: [], error: null })
    const inSpy = vi.fn().mockReturnValue({ order: orderSpy })
    const selectSpy = vi.fn().mockReturnValue({ in: inSpy })
    const supabase = { from: vi.fn().mockReturnValue({ select: selectSpy }) } as any

    await getPublishedListings(supabase)

    expect(inSpy).toHaveBeenCalledWith('status', ['Published', 'OutOfStock'])
  })

  it('the selected columns include status, so the UI can render the badge', async () => {
    const orderSpy = vi.fn().mockResolvedValue({ data: [], error: null })
    const selectSpy = vi.fn().mockReturnValue({ in: vi.fn().mockReturnValue({ order: orderSpy }) })
    const supabase = { from: vi.fn().mockReturnValue({ select: selectSpy }) } as any

    await getPublishedListings(supabase)

    const selectedColumns = selectSpy.mock.calls[0][0] as string
    expect(selectedColumns).toContain('status')
  })
})