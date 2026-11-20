import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Every event viewers must see goes to the session's live room. The item
// switch is tested by behaviour (present-listing-room.test.ts); this guard
// makes sure no later edit quietly drops one of the others. The web
// actions and the mobile routes share these cores.
const ROOT = join(__dirname, '..', '..')

const PUBLISH_POINTS: [string, string][] = [
  ['features/presentations/server/present-listing-core.ts', 'publishPresentationToRoom('],
  ['features/live-sessions/server/upcoming-selection-core.ts', 'publishUpcomingToRoom('],
  ['features/live-sessions/server/start-grading-core.ts', "publishGradingToRoom(liveSessionId, { status: 'started'"],
  ['features/grading-jobs/realtime/broadcast-grading-result.ts', "publishGradingToRoom(liveSessionId, { status: 'result'"],
  ['features/live-sessions/realtime/broadcast-session-ended.ts', 'publishSessionEndedToRoom('],
]

describe('live-session events reach the live room', () => {
  it.each(PUBLISH_POINTS)('%s publishes %s', (file, call) => {
    const source = readFileSync(join(ROOT, file), 'utf8')
    expect(source).toContain(call)
    // ...and through safely() (directly or via publishAfterResponse), so a
    // room problem can't fail the caller.
    expect(source.includes('safely(') || source.includes('publishAfterResponse(')).toBe(true)
  })

  it('the deselect path also refreshes the upcoming list', () => {
    const source = readFileSync(join(ROOT, 'features/live-sessions/server/upcoming-selection-core.ts'), 'utf8')
    expect(source.split('publishUpcomingToRoom(liveSessionId, at)').length - 1).toBe(2)
  })
})
