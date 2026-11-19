import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { LiveRoomView } from '../hooks/use-live-room'

// A viewer shut out of a full room (close 4001) keeps the video and the
// item the page already has, and is told why it may be out of date.
const m = vi.hoisted(() => ({ view: null as unknown }))
vi.mock('../hooks/use-live-room', () => ({ useLiveRoom: () => m.view }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('../components/webrtc-player', () => ({ WebRtcPlayer: () => <div>video</div> }))
vi.mock('@/features/presentations/components/presented-listing-panel', () => ({
  PresentedListingPanel: ({ listing }: { listing: { title: string } }) => <div>item: {listing.title}</div>,
}))
vi.mock('@/features/orders/components/buy-now-form', () => ({ BuyNowForm: () => <div>buy now</div> }))

import { LiveViewerExperience } from '../components/live-viewer-experience'

const listing = (id: string, title: string) => ({
  id,
  title,
  description: null,
  brand: 'Carhartt',
  category: 'Jackets & Coats',
  pieces_per_bale: 20,
  price: 400,
  available_quantity: 3,
  declared_grade: 'A',
  status: 'Published',
  created_at: '2026-11-01T10:00:00Z',
  supplier_display_name: 'Northgate',
})

const render = (view: LiveRoomView) => {
  m.view = view
  return renderToStaticMarkup(
    <LiveViewerExperience
      sessionId="s1"
      initialActivePresentation={{ id: 'p1', listing_id: 'l1' }}
      initialListingDetails={listing('l1', 'Server item') as never}
      playbackInfo={{ status: 'ready', webRtcPlaybackUrl: 'https://whep' }}
      viewerRole="reseller"
      initialUpcomingListings={[]}
      roomUrl="wss://rooms"
    />
  )
}

beforeEach(() => {
  m.view = null
})

describe('watch page when the live room is full', () => {
  it('keeps the video and the item from the server, can still buy, and explains', () => {
    const html = render({ status: 'full', state: null, version: 0, viewerCount: null })

    expect(html).toContain('video')
    expect(html).toContain('item: Server item')
    expect(html).toContain('buy now')
    expect(html).toContain('This session is very busy')
    expect(html).toContain('Show latest item')
  })

  it('connected: no notice, and the room\'s item wins over the server\'s', () => {
    const html = render({
      status: 'connected',
      state: { presentation: { presentationId: 'p2', listingId: 'l2', listing: listing('l2', 'Room item') }, upcoming: [], grading: null, ended: false },
      version: 2,
      viewerCount: 5,
    })

    expect(html).not.toContain('This session is very busy')
    expect(html).toContain('item: Room item')
  })

  it('reconnecting (not full) shows no busy notice', () => {
    expect(render({ status: 'reconnecting', state: null, version: 0, viewerCount: null })).not.toContain('very busy')
  })
})
