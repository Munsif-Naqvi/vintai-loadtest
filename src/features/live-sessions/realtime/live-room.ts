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

// What the app publishes to a session's live room (live-rooms/), and so
// what the watch page receives. Each event carries everything the page
// needs, so receiving one never sends a viewer back to the app or the
// database (design rule 4).
//
// Listing details and the upcoming list are read with the sign-in-free
// client: exactly what any viewer may see, never the supplier's own
// drafts.
//
// `at` is this server's clock. The room uses it only to drop an event that
// arrives later than a newer one of the same kind. A grading result always
// names its presentation, and the watch page ignores grading for any
// presentation other than the current one. Payload types and their checks:
// ../live-room-payloads.ts.

// The room relays JSON as is; this drops undefined and makes the types fit.
const asJson = (value: unknown): Json => JSON.parse(JSON.stringify(value)) as Json
const now = () => new Date().toISOString()

// A new item is being presented. Also sends the upcoming list, which the
// switch can change.
export async function publishPresentationToRoom(
  liveSessionId: string,
  presentation: { presentationId: string; listingId: string },
  at: string = now()
): Promise<void> {
  // Rooms switched off: don't even read what would have been sent.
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
  // Rooms switched off: don't even read what would have been sent.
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

// Starts the publish now but doesn't make the caller wait for it: the
// supplier's response (and their page re-render) goes out while the reads
// and the call to the room run alongside. after() only keeps the server
// running until the publish has finished (on Vercel, a function can
// otherwise stop once the response is sent). Pass `at` taken when the
// change was saved: the room orders events by it, so two quick switches
// can never end up the wrong way round, whichever publish finishes first.
// Outside a request (tests, scripts) after() is unavailable: wait for it.
export function publishAfterResponse(what: string, liveSessionId: string, publish: () => Promise<void>): Promise<void> {
  const inFlight = safely(what, liveSessionId, publish)
  try {
    after(() => inFlight)
  } catch {
    return inFlight
  }
  return Promise.resolve()
}

// Never let a room problem fail the caller: reading the listing or the
// upcoming list could still throw. Logged; viewers catch up on the next
// event or when they reconnect.
export async function safely(what: string, liveSessionId: string, publish: () => Promise<void>): Promise<void> {
  try {
    await publish()
  } catch (error) {
    console.error(`Live room: could not publish ${what} for session ${liveSessionId}:`, error)
  }
}
