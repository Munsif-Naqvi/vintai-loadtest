import { describe, it, expect } from 'vitest'
import { getUpcomingListingsForLiveSession } from '../queries/get-upcoming-listings-for-live-session'

function makeSupabase(options: {
  selections: unknown[] | null
  selectionsError?: unknown
  presented?: unknown[]
}) {
  return {
    from: (table: string) => {
      if (table === 'live_session_selected_listings') {
        return {
          select: () => ({
            eq: () =>
              Promise.resolve({
                data: options.selections,
                error: options.selectionsError ?? null,
              }),
          }),
        }
      }
      if (table === 'presentations') {
        return {
          select: () => ({
            eq: () => ({
              in: () => Promise.resolve({ data: options.presented ?? [] }),
            }),
          }),
        }
      }
      throw new Error(`unexpected table: ${table}`)
    },
  }
}

describe('getUpcomingListingsForLiveSession — simplified design (2026-08-26)', () => {
  it('a listing never presented is included', async () => {
    const supabase = makeSupabase({
      selections: [
        {
          listing_id: 'listing-1',
          created_at: '2026-08-26T10:00:00Z',
          listings: { id: 'listing-1', title: 'A', brand: 'B', category: 'C', price: 10, declared_grade: 'A' },
        },
      ],
      presented: [],
    })

    const result = await getUpcomingListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([
      { id: 'listing-1', title: 'A', brand: 'B', category: 'C', price: 10, declared_grade: 'A' },
    ])
  })

  it('a listing presented since this selection was made is EXCLUDED entirely, not tagged — no already_shown field exists at all', async () => {
    const supabase = makeSupabase({
      selections: [
        {
          listing_id: 'listing-1',
          created_at: '2026-08-26T10:00:00Z',
          listings: { id: 'listing-1', title: 'A', brand: 'B', category: 'C', price: 10, declared_grade: 'A' },
        },
        {
          listing_id: 'listing-2',
          created_at: '2026-08-26T10:00:00Z',
          listings: { id: 'listing-2', title: 'D', brand: 'E', category: 'F', price: 20, declared_grade: 'B' },
        },
      ],
      presented: [{ listing_id: 'listing-1', started_at: '2026-08-26T10:05:00Z' }],
    })

    const result = await getUpcomingListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toHaveLength(1)
    expect(result[0].id).toBe('listing-2')
    expect(result[0]).not.toHaveProperty('already_shown')
  })

  it('the currently-active listing needs no special exclusion — it already has a presentations row, so it is excluded by the same rule as any other presented listing', async () => {
    const supabase = makeSupabase({
      selections: [
        {
          listing_id: 'listing-1',
          created_at: '2026-08-26T10:00:00Z',
          listings: { id: 'listing-1', title: 'Active Now', brand: 'B', category: 'C', price: 10, declared_grade: 'A' },
        },
      ],
      presented: [{ listing_id: 'listing-1', started_at: '2026-08-26T10:05:00Z' }],
    })

    const result = await getUpcomingListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([])
  })

  it('returns an empty array when nothing is selected', async () => {
    const supabase = makeSupabase({ selections: [] })

    const result = await getUpcomingListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([])
  })

  it('returns an empty array on a query error', async () => {
    const supabase = makeSupabase({ selections: null, selectionsError: { message: 'boom' } })

    const result = await getUpcomingListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([])
  })

  it('Refinement 2: a listing removed and re-added (fresh selection row, newer created_at than the old presentation) is included again', async () => {
    const supabase = makeSupabase({
      selections: [
        {
          listing_id: 'listing-1',
          // Re-selected AFTER the earlier presentation below.
          created_at: '2026-08-28T12:00:00Z',
          listings: { id: 'listing-1', title: 'A', brand: 'B', category: 'C', price: 10, declared_grade: 'A' },
        },
      ],
      presented: [{ listing_id: 'listing-1', started_at: '2026-08-26T10:05:00Z' }],
    })

    const result = await getUpcomingListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([
      { id: 'listing-1', title: 'A', brand: 'B', category: 'C', price: 10, declared_grade: 'A' },
    ])
  })

  it('Refinement 2: presenting it again after re-add excludes it again', async () => {
    const supabase = makeSupabase({
      selections: [
        {
          listing_id: 'listing-1',
          created_at: '2026-08-28T12:00:00Z',
          listings: { id: 'listing-1', title: 'A', brand: 'B', category: 'C', price: 10, declared_grade: 'A' },
        },
      ],
      presented: [
        { listing_id: 'listing-1', started_at: '2026-08-26T10:05:00Z' },
        { listing_id: 'listing-1', started_at: '2026-08-28T12:30:00Z' },
      ],
    })

    const result = await getUpcomingListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([])
  })
})
