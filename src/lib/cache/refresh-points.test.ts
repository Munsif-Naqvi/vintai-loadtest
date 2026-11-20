import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Every write that changes what the cached public pages show must refresh
// that data (lib/cache/public-cache.ts). Each refresh is also exercised by
// the write's own tests where they exist; this guard makes sure a later
// edit can't quietly drop one and leave pages up to 60 s out of date.
const ROOT = join(__dirname, '..', '..')

const REFRESH_POINTS: Record<string, string[]> = {
  'PUBLIC_TAGS.listings': [
    'features/listings/actions/create-listing.ts',
    'features/listings/actions/update-listing.ts',
    'features/listings/actions/publish-listing.ts',
    'features/listings/actions/archive-listing.ts',
    'features/listings/actions/restore-listing.ts',
    'features/listings/actions/upload-listing-media.ts',
    'features/listings/actions/delete-listing-media.ts',
    'features/listings/actions/set-cover-listing-media.ts',
    'app/api/stripe/webhook/route.ts',
  ],
  'PUBLIC_TAGS.live': [
    'features/live-sessions/actions/create-live-session.ts',
    'features/live-sessions/server/start-live-session-core.ts',
    'features/live-sessions/server/go-live-now-core.ts',
    'features/live-sessions/server/record-heartbeat-core.ts',
    'features/live-sessions/server/end-live-session-core.ts',
    'features/live-sessions/server/expire-live-session-core.ts',
    'features/live-sessions/server/extend-startup-core.ts',
    'features/presentations/server/present-listing-core.ts',
  ],
  'PUBLIC_TAGS.reviews': ['features/reviews/actions/submit-order-reviews.ts'],
  'PUBLIC_TAGS.suppliers': [
    'features/auth/actions/update-display-name.ts',
    'features/auth/actions/upload-avatar.ts',
    'features/auth/actions/remove-avatar.ts',
  ],
}

// Every write that changes what a session's watch page shows refreshes
// that session's cached watch data (getCachedWatchPageData).
const WATCH_PAGE_REFRESH_POINTS = [
  'features/live-sessions/server/start-live-session-core.ts',
  'features/live-sessions/server/record-heartbeat-core.ts',
  'features/live-sessions/server/extend-startup-core.ts',
  'features/presentations/server/present-listing-core.ts',
  'features/live-sessions/server/upcoming-selection-core.ts',
  'features/live-sessions/server/end-live-session-core.ts',
  'features/live-sessions/server/expire-live-session-core.ts',
]

describe('writes that change a session\'s watch page refresh its cached copy', () => {
  it.each(WATCH_PAGE_REFRESH_POINTS)('%s refreshes liveSessionTag(…)', (file) => {
    expect(readFileSync(join(ROOT, file), 'utf8')).toMatch(/refreshPublicData\([^)]*liveSessionTag\(/)
  })

  it('the upcoming list refreshes on both add and remove', () => {
    const source = readFileSync(join(ROOT, 'features/live-sessions/server/upcoming-selection-core.ts'), 'utf8')
    expect(source.split('refreshPublicData(liveSessionTag(liveSessionId))').length - 1).toBe(2)
  })
})

describe('writes that change public data refresh the shared cache', () => {
  for (const [tag, files] of Object.entries(REFRESH_POINTS)) {
    it.each(files)(`%s refreshes ${tag}`, (file) => {
      const source = readFileSync(join(ROOT, file), 'utf8')
      expect(source).toContain(`refreshPublicData(${tag}`)
    })
  }
})
