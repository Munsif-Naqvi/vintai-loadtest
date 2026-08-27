import type { LiveSession } from '../types'

// Pure derivations over an already-fetched LiveSession[] (from
// getMyLiveSessions, already ordered soonest-scheduled-first) — no new
// query. A supplier is expected to have at most one Live session at a
// time in practice, but this deliberately just returns the first match
// rather than asserting uniqueness — that invariant, if it exists, is
// the domain's to enforce, not this helper's to assume.
export function getCurrentLiveSession(sessions: LiveSession[]): LiveSession | null {
  return sessions.find((session) => session.status === 'Live') ?? null
}

export function getUpcomingLiveSessions(sessions: LiveSession[]): LiveSession[] {
  return sessions.filter((session) => session.status === 'Scheduled')
}