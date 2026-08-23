import { describe, it, expect } from 'vitest'
import { getSelectedListingsForLiveSession } from '../queries/get-selected-listings-for-live-session'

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

describe('getSelectedListingsForLiveSession', () => {
  it('returns each selected listing with already_shown correctly computed (Option B)', async () => {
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
      presented: [{ listing_id: 'listing-1' }],
    })

    const result = await getSelectedListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([
      { id: 'listing-1', title: 'A', brand: 'B', category: 'C', price: 10, declared_grade: 'A', already_shown: true },
      { id: 'listing-2', title: 'D', brand: 'E', category: 'F', price: 20, declared_grade: 'B', already_shown: false },
    ])
  })

  it('returns an empty array (not a throw) when nothing is selected', async () => {
    const supabase = makeSupabase({ selections: [] })

    const result = await getSelectedListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([])
  })

  it('returns an empty array on a query error', async () => {
    const supabase = makeSupabase({ selections: null, selectionsError: { message: 'boom' } })

    const result = await getSelectedListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([])
  })

  it('skips a selection row whose joined listing is null (e.g. RLS silently hid it) rather than crashing', async () => {
    const supabase = makeSupabase({
      selections: [{ listing_id: 'listing-1', listings: null }],
    })

    const result = await getSelectedListingsForLiveSession(supabase as any, 'session-1')

    expect(result).toEqual([])
  })
})