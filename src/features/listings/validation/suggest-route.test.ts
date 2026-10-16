import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ListingSearchItem } from '../types'

const mocks = vi.hoisted(() => ({ searchListings: vi.fn(), createClient: vi.fn(), serviceRole: vi.fn() }))
vi.mock('@/features/listings/queries/search-listings', () => ({ searchListings: mocks.searchListings }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
// If the route ever reached for the service-role client (which bypasses
// RLS), this mock would record it.
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: mocks.serviceRole }))

import { GET } from '@/app/api/listings/suggest/route'

const item = (id: string, patch: Partial<ListingSearchItem> = {}): ListingSearchItem => ({
  id, title: `Title ${id}`, brand: 'Levi’s', category: 'Jackets & Coats', price: 120, declared_grade: 'A',
  status: 'Published', available_quantity: 2, pieces_per_bale: 20, created_at: '2026-10-01T10:00:00+00:00',
  supplier_display_name: 'Vault A', match_tier: 3, relevance: 3.9, ...patch,
})

const request = (q?: string) => new Request(`https://vintai.test/api/listings/suggest${q === undefined ? '' : `?q=${encodeURIComponent(q)}`}`)
const userClient = { kind: 'request-scoped client' }

beforeEach(() => {
  mocks.searchListings.mockReset()
  mocks.serviceRole.mockReset()
  mocks.createClient.mockReset().mockResolvedValue(userClient)
})

describe('GET /api/listings/suggest', () => {
  it('rejects missing, too-short and too-long queries with 400, without searching', async () => {
    for (const q of [undefined, '', ' ', 'a', 'a'.repeat(101)]) {
      const response = await GET(request(q))
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: 'invalid_query' })
    }
    expect(mocks.searchListings).not.toHaveBeenCalled()
  })

  it('uses the shared search with the autocomplete input: 5 results, relevance, no filters', async () => {
    mocks.searchListings.mockResolvedValue({ ok: true, data: { items: [], total: 0, limit: 5, offset: 0 } })
    await GET(request('  levis  '))
    expect(mocks.searchListings).toHaveBeenCalledWith(userClient, {
      query: 'levis', category: null, grade: null, minPrice: null, maxPrice: null,
      inStockOnly: false, sort: 'relevance', limit: 5, offset: 0,
    })
  })

  it('runs as the request’s own user (RLS applies), never the service role', async () => {
    mocks.searchListings.mockResolvedValue({ ok: true, data: { items: [], total: 0, limit: 5, offset: 0 } })
    await GET(request('levis'))
    expect(mocks.createClient).toHaveBeenCalledTimes(1)
    expect(mocks.serviceRole).not.toHaveBeenCalled()
  })

  it('returns only the suggestion fields, in the database’s order', async () => {
    mocks.searchListings.mockResolvedValue({
      ok: true,
      data: { items: [item('b'), item('a', { status: 'OutOfStock' })], total: 2, limit: 5, offset: 0 },
    })
    const response = await GET(request('levis'))
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({
      suggestions: [
        { id: 'b', title: 'Title b', brand: 'Levi’s', category: 'Jackets & Coats', price: 120, status: 'Published' },
        { id: 'a', title: 'Title a', brand: 'Levi’s', category: 'Jackets & Coats', price: 120, status: 'OutOfStock' },
      ],
    })
  })

  it('no matches is a 200 with an empty list', async () => {
    mocks.searchListings.mockResolvedValue({ ok: true, data: { items: [], total: 0, limit: 5, offset: 0 } })
    const response = await GET(request('zzzz'))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ suggestions: [] })
  })

  it('a search failure is a 503 with a generic error, never an empty list or database detail', async () => {
    mocks.searchListings.mockResolvedValue({ ok: false, error: 'unavailable' })
    const response = await GET(request('levis'))
    expect(response.status).toBe(503)
    const body = await response.json()
    expect(body).toEqual({ error: 'unavailable' })
    expect(body).not.toHaveProperty('suggestions')
  })
})
