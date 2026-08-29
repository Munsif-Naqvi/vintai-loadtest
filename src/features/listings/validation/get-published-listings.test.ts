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

  it('Refinement 9 (2026-08-28): with no limit argument, .limit() is never called — the full-catalogue page keeps its exact prior behavior', async () => {
    const limitSpy = vi.fn()
    const orderSpy = vi.fn().mockResolvedValue({ data: [], error: null })
    const selectSpy = vi.fn().mockReturnValue({ in: vi.fn().mockReturnValue({ order: orderSpy }) })
    const supabase = { from: vi.fn().mockReturnValue({ select: selectSpy }) } as any

    await getPublishedListings(supabase)

    expect(limitSpy).not.toHaveBeenCalled()
  })

  it('Refinement 9 (2026-08-28): with a limit argument, .limit() is called with that exact value, same status filter and ordering unchanged', async () => {
    const limitSpy = vi.fn().mockResolvedValue({ data: [], error: null })
    const orderSpy = vi.fn().mockReturnValue({ limit: limitSpy })
    const inSpy = vi.fn().mockReturnValue({ order: orderSpy })
    const selectSpy = vi.fn().mockReturnValue({ in: inSpy })
    const supabase = { from: vi.fn().mockReturnValue({ select: selectSpy }) } as any

    await getPublishedListings(supabase, 12)

    expect(inSpy).toHaveBeenCalledWith('status', ['Published', 'OutOfStock'])
    expect(orderSpy).toHaveBeenCalledWith('created_at', { ascending: false })
    expect(limitSpy).toHaveBeenCalledWith(12)
  })
})