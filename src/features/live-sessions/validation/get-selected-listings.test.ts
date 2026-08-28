import { describe, it, expect } from 'vitest'
import { getSelectedListingsForLiveSession } from '../queries/get-selected-listings-for-live-session'

function makeSupabase(options: { selections: unknown[] | null; selectionsError?: unknown }) {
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
      throw new Error(`unexpected table: ${table}`)
    },
  }
}

describe('getSelectedListingsForLiveSession — Refinement 2 (2026-08-28)', () => {
  it('includes a listing that has already been presented — no filtering by presentation history', async () => {
    const supabase = makeSupabase({
      selections: [
        {
          listing_id: 'listing-1',
          listings: { id: 'listing-1', title: 'A', brand: 'B', category: 'C', price: 10, declared_grade: 'A' },
        },
        {
          listing_id: 'listing-2',
          listings: { id: 'listing-2', title: 'D', brand: 'E', category: 'F', price: 20, declared_grade: 'B' },
        },
      ],
    })

    const result = await getSelectedListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([
      { id: 'listing-1', title: 'A', brand: 'B', category: 'C', price: 10, declared_grade: 'A' },
      { id: 'listing-2', title: 'D', brand: 'E', category: 'F', price: 20, declared_grade: 'B' },
    ])
  })

  it('returns an empty array when nothing is selected', async () => {
    const supabase = makeSupabase({ selections: [] })

    const result = await getSelectedListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([])
  })

  it('returns an empty array on a query error', async () => {
    const supabase = makeSupabase({ selections: null, selectionsError: { message: 'boom' } })

    const result = await getSelectedListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([])
  })
})
