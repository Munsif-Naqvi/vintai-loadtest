import { after } from 'next/server'
import { publicSupabase } from '@/lib/cache/public-cache'
import { liveRoomsConfig, publishRoomEvent } from '@/lib/live-rooms/client'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import type { RoomGrading, RoomPresentation } from '../live-room-payloads'
import type { Json } from '../../../../live-rooms/src/protocol'
import {
  getUpcomingListingsForLiveSession,
  type UpcomingListing,
} from '../queries/get-upcoming-listings-for-live-session'

// What the app publishes to a session's live room. Each event carries
// everything the page needs, so viewers never call back to the app.
// Listings are read with the anon client, so drafts can't leak. `at` (this
// server's clock) only lets the room drop stale events; grading results
// name their presentation, and the page ignores other presentations'.
// Payload types: ../live-room-payloads.ts.

// The room relays JSON as is; this drops undefined and makes the types fit.
const asJson = (value: unknown): Json => JSON.parse(JSON.stringify(value)) as Json
const now = () => new Date().toISOString()

// A new item; also sends the upcoming list, which a switch can change.
export async function publishPresentationToRoom(
  liveSessionId: string,
  presentation: { presentationId: string; listingId: string },
  at: string = now()
): Promise<void> {
  // Rooms switched off: skip the reads too.
  if (!liveRoomsConfig()) return
  const supabase = publicSupabase()
  const [listing, upcoming] = await Promise.all([
    getPublishedListingById(supabase, presentation.listingId),
    getUpcomingListingsForLiveSession(supabase, liveSessionId),
  ])
  const payload: RoomPresentation = { ...presentation, listing }
  await publishRoomEvent(liveSessionId, {
    type: 'presentation',
    at,
    presentation: asJson(payload),
    upcoming: asJson(upcoming) as Json[],
  })
}

// The supplier added or removed a listing from the upcoming list.
export async function publishUpcomingToRoom(liveSessionId: string, at: string = now()): Promise<void> {
  // Rooms switched off: skip the reads too.
  if (!liveRoomsConfig()) return
  const upcoming: UpcomingListing[] = await getUpcomingListingsForLiveSession(publicSupabase(), liveSessionId)
  await publishRoomEvent(liveSessionId, { type: 'upcoming', at, upcoming: asJson(upcoming) as Json[] })
}

export async function publishGradingToRoom(liveSessionId: string, grading: RoomGrading): Promise<void> {
  await publishRoomEvent(liveSessionId, { type: 'grading', at: now(), grading: asJson(grading) })
}

export async function publishSessionEndedToRoom(liveSessionId: string): Promise<void> {
  await publishRoomEvent(liveSessionId, { type: 'session_ended', at: now() })
}

// The time a change was saved, for an event published later (below).
export const savedAt = now

// Publishes without making the supplier wait; after() keeps the server
// alive until it's done (a function can stop once the response is sent).
// Pass `at` from when the change was saved so the room orders quick
// switches correctly whichever publish finishes first. Outside a request
// (tests, scripts) it's awaited instead.
export function publishAfterResponse(what: string, liveSessionId: string, publish: () => Promise<void>): Promise<void> {
  const inFlight = safely(what, liveSessionId, publish)
  try {
    after(() => inFlight)
  } catch {
    return inFlight
  }
  return Promise.resolve()
}

// A room problem never fails the caller; logged, and viewers catch up on
// the next event or reconnect.
export async function safely(what: string, liveSessionId: string, publish: () => Promise<void>): Promise<void> {
  try {
    await publish()
  } catch (error) {
    console.error(`Live room: could not publish ${what} for session ${liveSessionId}:`, error)
  }
}
