import { z } from 'zod'
import { getCachedRoomViewerCounts } from '@/features/live-sessions/queries/cached'
import { mobileError, mobileJson } from '@/lib/api/mobile-route'
import { MAX_COUNTS_PER_REQUEST } from '../../../../../../live-rooms/src/protocol'

export const runtime = 'nodejs'

// #17 Viewer counts for discovery cards: ?ids=<id>,<id>,… (at most 100).
// Public, like the web's discovery pages, and served from the same shared
// cache, so a count can be up to a minute old and an app refresh never
// wakes the rooms. A session with no count (rooms off or unreachable,
// unknown id) is simply missing from `counts`: show no count.
const idSchema = z.uuid()

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get('ids') ?? ''
  const ids = raw
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean)

  if (ids.length === 0 || ids.length > MAX_COUNTS_PER_REQUEST || !ids.every((id) => idSchema.safeParse(id).success)) {
    return mobileError('invalid', `ids must be 1–${MAX_COUNTS_PER_REQUEST} comma-separated session ids.`)
  }

  return mobileJson({ counts: await getCachedRoomViewerCounts(ids) })
}
