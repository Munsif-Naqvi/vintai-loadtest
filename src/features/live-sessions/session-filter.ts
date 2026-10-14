import type { LiveSession } from './types'

// Supplier Live Sessions filters. Each filter is one of the authoritative
// session statuses (never derived from broadcast state), plus 'All'.
export const SESSION_FILTERS = ['Live', 'Scheduled', 'Ended', 'Expired', 'All'] as const
export type SessionFilter = (typeof SESSION_FILTERS)[number]

export const DEFAULT_SESSION_FILTER: SessionFilter = 'Live'

// Keeps the input order (the query's existing ordering) within each filter.
export function filterSessionsByStatus<T extends Pick<LiveSession, 'status'>>(
  sessions: T[],
  filter: SessionFilter
): T[] {
  return filter === 'All' ? sessions : sessions.filter((session) => session.status === filter)
}

export function countSessionsByFilter(
  sessions: Pick<LiveSession, 'status'>[]
): Record<SessionFilter, number> {
  const counts: Record<SessionFilter, number> = { Live: 0, Scheduled: 0, Ended: 0, Expired: 0, All: sessions.length }
  for (const session of sessions) {
    counts[session.status] += 1
  }
  return counts
}

export const SESSION_FILTER_EMPTY_STATES: Record<SessionFilter, { title: string; description: string }> = {
  Live: {
    title: 'No live sessions right now',
    description: 'Use Go Live Now above, or start one of your scheduled sessions.',
  },
  Scheduled: {
    title: 'No scheduled sessions',
    description: 'Schedule a session to plan your next live sale.',
  },
  Ended: {
    title: 'No ended sessions yet',
    description: 'Sessions you end yourself will appear here.',
  },
  Expired: {
    title: 'No expired sessions',
    description: 'Sessions closed automatically, for example when they weren’t started in time, will appear here.',
  },
  All: {
    title: 'No live sessions yet',
    description:
      'You haven’t created any live sessions yet. Schedule one or Go Live Now to start presenting inventory to resellers.',
  },
}
