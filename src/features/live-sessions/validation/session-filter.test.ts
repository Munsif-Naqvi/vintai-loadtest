import { describe, it, expect } from 'vitest'
import {
  DEFAULT_SESSION_FILTER,
  SESSION_FILTERS,
  SESSION_FILTER_EMPTY_STATES,
  countSessionsByFilter,
  filterSessionsByStatus,
} from '../session-filter'

// Order as returned by getMyLiveSessions (scheduled_start_at descending).
const SESSIONS = [
  { id: 's3', status: 'Scheduled' as const },
  { id: 'l1', status: 'Live' as const },
  { id: 's1', status: 'Scheduled' as const },
  { id: 'e1', status: 'Ended' as const },
  { id: 'x1', status: 'Expired' as const },
  { id: 'e2', status: 'Ended' as const },
]
const ids = (list: { id: string }[]) => list.map((s) => s.id)

describe('session filters', () => {
  it('1. defaults to Live, with the five filters in order', () => {
    expect(DEFAULT_SESSION_FILTER).toBe('Live')
    expect(SESSION_FILTERS).toEqual(['Live', 'Scheduled', 'Ended', 'Expired', 'All'])
  })

  it('2/3. each status filter returns only that status, keeping the query order', () => {
    expect(ids(filterSessionsByStatus(SESSIONS, 'Live'))).toEqual(['l1'])
    expect(ids(filterSessionsByStatus(SESSIONS, 'Scheduled'))).toEqual(['s3', 's1'])
    expect(ids(filterSessionsByStatus(SESSIONS, 'Ended'))).toEqual(['e1', 'e2'])
    expect(ids(filterSessionsByStatus(SESSIONS, 'Expired'))).toEqual(['x1'])
  })

  it('4. All returns every session unchanged', () => {
    expect(ids(filterSessionsByStatus(SESSIONS, 'All'))).toEqual(ids(SESSIONS))
  })

  it('counts per filter add up, with All = total', () => {
    expect(countSessionsByFilter(SESSIONS)).toEqual({ Live: 1, Scheduled: 2, Ended: 2, Expired: 1, All: 6 })
  })

  it('5. empty results per filter, and every filter has its own empty-state copy', () => {
    const onlyEnded = [{ id: 'e1', status: 'Ended' as const }]
    expect(filterSessionsByStatus(onlyEnded, 'Live')).toEqual([])
    expect(filterSessionsByStatus([], 'All')).toEqual([])
    for (const filter of SESSION_FILTERS) {
      expect(SESSION_FILTER_EMPTY_STATES[filter].title.length).toBeGreaterThan(0)
    }
    expect(new Set(SESSION_FILTERS.map((f) => SESSION_FILTER_EMPTY_STATES[f].title)).size).toBe(5)
  })
})
