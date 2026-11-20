import { describe, it, expect, vi, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({ live: vi.fn() }))
vi.mock('../queries/get-public-live-sessions', () => ({ fetchPublicLiveSessions: mocks.live }))

import {
  getLiveListingIds,
  getLiveListingIdsForSessions,
} from '../queries/get-live-listings'

// A fake client whose presentations query records its filters and resolves
// to `result`.
function fakeClient(result: { data: unknown; error: unknown }) {
  const calls: { method: string; args: unknown[] }[] = []
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'in', 'eq', 'is', 'limit']) {
    chain[method] = (...args: unknown[]) => {
      calls.push({ method, args })
      return chain
    }
  }
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  const client = {
    from: (table: string) => {
      calls.push({ method: 'from', args: [table] })
      return chain
    },
  }
  return { client: client as never, calls }
}

const session = (id: string, availability: 'live' | 'starting_soon' | 'reconnecting') => ({ id, title: `Session ${id}`, availability })

beforeEach(() => {
  mocks.live.mockReset()
})

describe('getLiveListingIdsForSessions', () => {
  it('reads active presentations of sessions whose video is up, only', async () => {
    const { client, calls } = fakeClient({ data: [{ listing_id: 'l1' }, { listing_id: 'l2' }], error: null })
    const ids = await getLiveListingIdsForSessions(client, [session('a', 'live'), session('b', 'starting_soon'), session('c', 'reconnecting')])
    expect([...ids]).toEqual(['l1', 'l2'])
    expect(calls).toContainEqual({ method: 'from', args: ['presentations'] })
    expect(calls).toContainEqual({ method: 'in', args: ['live_session_id', ['a']] })
    expect(calls).toContainEqual({ method: 'is', args: ['ended_at', null] })
  })

  it('no live sessions: no query, empty set', async () => {
    const { client, calls } = fakeClient({ data: [], error: null })
    expect((await getLiveListingIdsForSessions(client, [session('b', 'starting_soon')])).size).toBe(0)
    expect(calls).toHaveLength(0)
  })

  it('a failed read means "nothing live", never an error', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'boom' } })
    expect((await getLiveListingIdsForSessions(client, [session('a', 'live')])).size).toBe(0)
  })
})

describe('getLiveListingIds', () => {
  it('a failed live-session read means "nothing live"', async () => {
    mocks.live.mockResolvedValue({ ok: false })
    const { client, calls } = fakeClient({ data: [], error: null })
    expect((await getLiveListingIds(client)).size).toBe(0)
    expect(calls).toHaveLength(0)
  })
})
