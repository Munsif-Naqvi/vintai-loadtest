import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { applyRoomMessage, reconnectDelay, type LiveRoomView } from '../hooks/use-live-room'
import { readRoomGrading, readRoomPresentation, readRoomUpcoming } from '../live-room-payloads'
import { LiveGradingResultViewer } from '../components/live-grading-result-viewer'
import { LiveViewerCountBadge } from '../components/live-viewer-count-badge'
import type { RoomState } from '../../../../live-rooms/src/protocol'

const LISTING = {
  id: 'l1',
  title: 'Carhartt jackets',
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
}
const UPCOMING = [{ id: 'l2', title: "Levi's 501s", brand: "Levi's", category: 'Bottoms & Trousers', price: 300, declared_grade: 'B' }]
const RESULT = {
  status: 'Completed',
  observed_grade: 'A',
  assessment_status: 'assessable',
  confidence: 0.9,
  assessment: 'Clean',
  defects_found: [],
  uncertainty_reason: null,
  verification_result: 'Match',
  verification_reason: null,
  failure_reason: null,
}

const state = (overrides: Partial<RoomState> = {}): RoomState => ({
  presentation: { presentationId: 'p1', listingId: 'l1', listing: LISTING },
  upcoming: UPCOMING,
  grading: null,
  ended: false,
  ...overrides,
})
const empty: LiveRoomView = { status: 'connecting', state: null, version: 0, viewerCount: null }

describe('reconnecting: a restarted room never gets all its viewers back at once', () => {
  it('first retry: uniformly spread over a window that grows with the room (≈500 reconnects/s), 1–30 s', () => {
    // Small room: within 1 s.
    expect(reconnectDelay(0, 20, () => 0)).toBe(0)
    expect(reconnectDelay(0, 20, () => 0.999)).toBe(999)
    // 10,000 viewers: spread over 20 s, so ~500 a second come back.
    expect(reconnectDelay(0, 10_000, () => 0.5)).toBe(10_000)
    expect(reconnectDelay(0, 10_000, () => 0.999)).toBe(19_980)
    // Capped at 30 s however big.
    expect(reconnectDelay(0, 100_000, () => 0.999)).toBe(29_970)
  })

  it('later retries double from 2 s to a 30 s cap, ±50%, never shorter than the room\'s window', () => {
    expect(reconnectDelay(1, 20, () => 0.5)).toBe(2000)
    expect(reconnectDelay(3, 20, () => 0.5)).toBe(8000)
    expect(reconnectDelay(20, 20, () => 0.5)).toBe(30000)
    expect(reconnectDelay(1, 20, () => 0)).toBe(1000)
    expect(reconnectDelay(1, 10_000, () => 0.5)).toBe(20_000)
  })

  it('500 viewers of a restarted room: no second gets more than ~500 of them', () => {
    const delays = Array.from({ length: 500 }, () => reconnectDelay(0, 500))
    expect(Math.max(...delays)).toBeLessThanOrEqual(1000)
    const tenThousand = Array.from({ length: 10_000 }, () => reconnectDelay(0, 10_000))
    const perSecond = new Map<number, number>()
    for (const d of tenThousand) perSecond.set(Math.floor(d / 1000), (perSecond.get(Math.floor(d / 1000)) ?? 0) + 1)
    expect(Math.max(...perSecond.values())).toBeLessThan(650)
  })
})

describe('room messages → what the page shows', () => {
  it('snapshot and update replace the whole state; count only the count', () => {
    const afterSnapshot = applyRoomMessage(empty, { type: 'snapshot', protocol: 1, version: 3, state: state(), viewerCount: 12 })
    expect(afterSnapshot).toEqual({ status: 'connected', state: state(), version: 3, viewerCount: 12 })

    const afterCount = applyRoomMessage(afterSnapshot, { type: 'count', viewerCount: 40 })
    expect(afterCount).toEqual({ ...afterSnapshot, viewerCount: 40 })

    const ended = applyRoomMessage(afterCount, { type: 'update', version: 4, state: state({ ended: true }), viewerCount: 40 })
    expect(ended.status).toBe('ended')
  })
})

describe('payload checks: anything malformed is treated as absent', () => {
  it('reads a well-formed item, upcoming list and grading', () => {
    const s = state({ grading: { status: 'result', presentationId: 'p1', gradingJobId: 'j1', result: RESULT } })
    expect(readRoomPresentation(s)).toMatchObject({ presentationId: 'p1', listing: { id: 'l1', title: 'Carhartt jackets' } })
    expect(readRoomUpcoming(s)).toEqual(UPCOMING)
    expect(readRoomGrading(s)).toMatchObject({ status: 'result', presentationId: 'p1' })
  })

  it('no room yet, or junk: null, never a half-formed item', () => {
    expect(readRoomPresentation(null)).toBeNull()
    expect(readRoomPresentation(state({ presentation: null }))).toBeNull()
    expect(readRoomPresentation(state({ presentation: { presentationId: 'p1' } }))).toBeNull()
    expect(readRoomPresentation(state({ presentation: { presentationId: 'p1', listingId: 'l1', listing: { id: 'l1', price: 'free' } } }))).toBeNull()
    expect(readRoomUpcoming(state({ upcoming: [{ id: 'x' }] }))).toBeNull()
    expect(readRoomGrading(state({ grading: { status: 'result', presentationId: 'p1' } }))).toBeNull()
  })

  it('a listing that is no longer public is null, and still a valid item', () => {
    expect(readRoomPresentation(state({ presentation: { presentationId: 'p1', listingId: 'l1', listing: null } }))).toEqual({
      presentationId: 'p1',
      listingId: 'l1',
      listing: null,
    })
  })
})

describe('grading overlay', () => {
  const render = (grading: Parameters<typeof LiveGradingResultViewer>[0]['grading'], active: string | null) =>
    renderToStaticMarkup(<LiveGradingResultViewer grading={grading} activePresentationId={active} />)

  it('shows "verifying" while grading runs for the item on screen', () => {
    expect(render({ status: 'started', presentationId: 'p1' }, 'p1')).toContain('Verifying against the declared grade')
  })

  it('shows the result for the item on screen', () => {
    expect(render({ status: 'result', presentationId: 'p1', gradingJobId: 'j1', result: RESULT as never }, 'p1')).toContain(
      "Matches supplier&#x27;s declared grade"
    )
  })

  it('ignores grading for any other item (late or reordered events)', () => {
    expect(render({ status: 'started', presentationId: 'p-old' }, 'p1')).toBe('')
    expect(render({ status: 'result', presentationId: 'p-old', gradingJobId: 'j1', result: RESULT as never }, 'p1')).toBe('')
  })

  it('a cancelled grading shows nothing', () => {
    expect(render({ status: 'result', presentationId: 'p1', gradingJobId: 'j1', result: { ...RESULT, status: 'Cancelled' } as never }, 'p1')).toBe('')
  })
})

describe('viewer count badge', () => {
  it('shows the count; unknown shows nothing', () => {
    expect(renderToStaticMarkup(<LiveViewerCountBadge count={42} />)).toContain('42 watching')
    expect(renderToStaticMarkup(<LiveViewerCountBadge count={null} />)).toBe('')
  })
})
