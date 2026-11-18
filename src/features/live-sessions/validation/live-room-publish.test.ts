import { describe, it, expect, vi, beforeEach } from 'vitest'

// What the app sends to a session's live room, and that a room problem
// never reaches the supplier.

const m = vi.hoisted(() => ({
  publishRoomEvent: vi.fn(),
  configured: vi.fn(),
  listing: vi.fn(),
  upcoming: vi.fn(),
  publicClient: { marker: 'anon' },
}))
vi.mock('@/lib/live-rooms/client', () => ({ publishRoomEvent: m.publishRoomEvent, liveRoomsConfig: m.configured }))
vi.mock('@/lib/cache/public-cache', () => ({ publicSupabase: () => m.publicClient }))
vi.mock('@/features/listings/queries/get-published-listing-by-id', () => ({ getPublishedListingById: m.listing }))
vi.mock('../queries/get-upcoming-listings-for-live-session', () => ({ getUpcomingListingsForLiveSession: m.upcoming }))

import {
  publishGradingToRoom,
  publishPresentationToRoom,
  publishSessionEndedToRoom,
  publishUpcomingToRoom,
  safely,
} from '../realtime/live-room'

const SESSION = 'session-1'
const LISTING = { id: 'l1', title: 'Carhartt jackets', price: 400, description: undefined }
const UPCOMING = [{ id: 'l2', title: 'Levi\'s 501s', brand: "Levi's", category: 'Bottoms & Trousers', price: 300, declared_grade: 'A' }]

beforeEach(() => {
  for (const fn of [m.publishRoomEvent, m.configured, m.listing, m.upcoming]) fn.mockReset()
  m.configured.mockReturnValue({ url: 'https://rooms.test', secret: 's' })
  m.listing.mockResolvedValue(LISTING)
  m.upcoming.mockResolvedValue(UPCOMING)
  m.publishRoomEvent.mockResolvedValue({ ok: true })
})

describe('publishing to a live room', () => {
  it('an item switch carries the item, its details and the upcoming list: viewers never call back', async () => {
    await publishPresentationToRoom(SESSION, { presentationId: 'p1', listingId: 'l1' })

    expect(m.listing).toHaveBeenCalledWith(m.publicClient, 'l1')
    expect(m.upcoming).toHaveBeenCalledWith(m.publicClient, SESSION)
    const [session, event] = m.publishRoomEvent.mock.calls[0]
    expect(session).toBe(SESSION)
    expect(event).toEqual({
      type: 'presentation',
      at: expect.any(String),
      // undefined dropped: the room only relays JSON
      presentation: { presentationId: 'p1', listingId: 'l1', listing: { id: 'l1', title: 'Carhartt jackets', price: 400 } },
      upcoming: UPCOMING,
    })
    expect(Number.isNaN(Date.parse(event.at))).toBe(false)
  })

  it('public data only: listing and upcoming list are read with the sign-in-free client', async () => {
    await publishUpcomingToRoom(SESSION)
    expect(m.upcoming).toHaveBeenCalledWith(m.publicClient, SESSION)
    expect(m.publishRoomEvent).toHaveBeenCalledWith(SESSION, { type: 'upcoming', at: expect.any(String), upcoming: UPCOMING })
  })

  it('grading names its presentation, so viewers can ignore a stale one', async () => {
    await publishGradingToRoom(SESSION, { status: 'started', presentationId: 'p1' })
    expect(m.publishRoomEvent).toHaveBeenCalledWith(SESSION, {
      type: 'grading',
      at: expect.any(String),
      grading: { status: 'started', presentationId: 'p1' },
    })
  })

  it('session ended', async () => {
    await publishSessionEndedToRoom(SESSION)
    expect(m.publishRoomEvent).toHaveBeenCalledWith(SESSION, { type: 'session_ended', at: expect.any(String) })
  })

  it('rooms switched off: nothing is read or sent', async () => {
    m.configured.mockReturnValue(null)
    await publishPresentationToRoom(SESSION, { presentationId: 'p1', listingId: 'l1' })
    await publishUpcomingToRoom(SESSION)
    expect(m.listing).not.toHaveBeenCalled()
    expect(m.upcoming).not.toHaveBeenCalled()
    expect(m.publishRoomEvent).not.toHaveBeenCalled()
  })

  it('safely(): a failure while preparing an event is logged, never thrown', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    m.listing.mockRejectedValue(new Error('db down'))

    await expect(
      safely('presentation', SESSION, () => publishPresentationToRoom(SESSION, { presentationId: 'p1', listingId: 'l1' }))
    ).resolves.toBeUndefined()
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
})
