import type { LiveSession } from '../types'

// Derived from getMyLiveSessions (soonest first). Returns the first Live
// match without asserting there's only one.
export function getCurrentLiveSession(sessions: LiveSession[]): LiveSession | null {
  return sessions.find((session) => session.status === 'Live') ?? null
}

export function getUpcomingLiveSessions(sessions: LiveSession[]): LiveSession[] {
  return sessions.filter((session) => session.status === 'Scheduled')
}