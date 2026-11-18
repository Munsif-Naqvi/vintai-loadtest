import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/features/listings/queries/has-published-listing', () => ({ hasPublishedListing: vi.fn() }))
vi.mock('@/lib/cloudflare/stream', () => ({ createLiveInput: vi.fn(), deleteLiveInput: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))

import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { hasPublishedListing } from '../../../features/listings/queries/has-published-listing'
import { createLiveInput, deleteLiveInput } from '../../../lib/cloudflare/stream'
import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { startLiveSessionCore } from '../server/start-live-session-core'

const NOW = Date.parse('2026-10-12T22:00:00.000Z')
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString()
const VERIFIED = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
const INGEST = {
  rtmpsUrl: 'rtmps://live.example/',
  rtmpsStreamKey: 'rtmps-key',
  rtmpUrl: 'rtmp://live.example/',
  rtmpStreamKey: 'rtmp-key',
  webRtcPublishUrl: 'https://customer-x.cloudflarestream.com/key/webRTC/publish',
  hlsManifestUrl: '',
  webRtcPlaybackUrl: '',
}
const SCHEDULED = { id: 's1', status: 'Scheduled', scheduled_start_at: hoursAgo(1), cloudflare_stream_id: null }

// User client: the owner-filtered session read. Returns the row only when
// the .eq filters match it, like PostgREST + RLS.
function userClient(row: (typeof SCHEDULED & { supplier_id: string }) | null) {
  const filters: Record<string, unknown> = {}
  const chain = {
    eq: vi.fn((col: string, val: unknown) => {
      filters[col] = val
      return chain
    }),
    single: vi.fn(async () =>
      row && Object.entries(filters).every(([k, v]) => (row as Record<string, unknown>)[k] === v)
        ? { data: row, error: null }
        : { data: null, error: { code: 'PGRST116' } }
    ),
  }
  return { from: vi.fn(() => ({ select: () => chain })), chain }
}

// Service client: the conditional Live update.
function serviceClient(updateResult: { data: unknown; error: unknown } = { data: [{ id: 's1' }], error: null }) {
  const calls: Array<[string, string, unknown]> = []
  const chain = {
    eq: vi.fn((c: string, v: unknown) => (calls.push(['eq', c, v]), chain)),
    gte: vi.fn((c: string, v: unknown) => (calls.push(['gte', c, v]), chain)),
    select: vi.fn(() => Promise.resolve(updateResult)),
  }
  const update = vi.fn(() => chain)
  vi.mocked(createServiceRoleClient).mockReturnValue({ from: vi.fn(() => ({ update })) } as never)
  return { update, calls }
}

const run = (supabase: unknown, userId = 'supplier-1') =>
  startLiveSessionCore({ supabase: supabase as never, user: { id: userId } }, 's1')

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(NOW))
  vi.mocked(getProfileById).mockReset().mockResolvedValue(VERIFIED as never)
  vi.mocked(hasPublishedListing).mockReset().mockResolvedValue(true)
  vi.mocked(createLiveInput).mockReset().mockResolvedValue({ uid: 'cf-uid-1', ingest: INGEST })
  vi.mocked(deleteLiveInput).mockReset().mockResolvedValue(undefined)
  vi.mocked(createServiceRoleClient).mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => vi.useRealTimers())

describe('startLiveSessionCore (shared core)', () => {
  it.each([
    ['scheduled an hour ago', hoursAgo(1)],
    ['scheduled for later today', hoursAgo(-3)],
    ['just inside the 12-hour window', hoursAgo(11.9)],
  ])('valid Scheduled session (%s): goes Live with a new input; returns the id and ingest', async (_name, scheduledAt) => {
    const { from } = userClient({ ...SCHEDULED, scheduled_start_at: scheduledAt, supplier_id: 'supplier-1' })
    const { update, calls } = serviceClient()

    const result = await run({ from })

    expect(result).toEqual({ success: true, sessionId: 's1', ingest: INGEST })
    expect(createLiveInput).toHaveBeenCalledWith('live-session-s1')
    expect(update).toHaveBeenCalledWith({ status: 'Live', started_at: new Date(NOW).toISOString(), cloudflare_stream_id: 'cf-uid-1' })
    expect(calls).toEqual([
      ['eq', 'id', 's1'],
      ['eq', 'supplier_id', 'supplier-1'],
      ['eq', 'status', 'Scheduled'],
      ['gte', 'scheduled_start_at', hoursAgo(12)],
    ])
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })

  it('saves the new input\'s playback URL with the Live update, so the watch page never asks Cloudflare', async () => {
    const playbackUrl = 'https://customer-x.cloudflarestream.com/uid/webRTC/play'
    vi.mocked(createLiveInput).mockResolvedValue({ uid: 'cf-uid-1', ingest: { ...INGEST, webRtcPlaybackUrl: playbackUrl } })
    const { from } = userClient({ ...SCHEDULED, supplier_id: 'supplier-1' })
    const { update } = serviceClient()

    await run({ from })

    expect(update).toHaveBeenCalledWith({
      status: 'Live',
      started_at: new Date(NOW).toISOString(),
      cloudflare_stream_id: 'cf-uid-1',
      webrtc_playback_url: playbackUrl,
    })
  })

  it('session owned by another supplier: not found, no Cloudflare call', async () => {
    const { from } = userClient({ ...SCHEDULED, supplier_id: 'supplier-2' })

    expect(await run({ from })).toEqual({
      success: false,
      error: 'This live session does not exist, or does not belong to you.',
    })
    expect(createLiveInput).not.toHaveBeenCalled()
  })

  it('missing session: not found', async () => {
    const { from } = userClient(null)

    expect(await run({ from })).toMatchObject({ success: false, error: 'This live session does not exist, or does not belong to you.' })
  })

  it('outside the 12-hour start window: rejected, no Cloudflare call', async () => {
    const { from } = userClient({ ...SCHEDULED, scheduled_start_at: hoursAgo(12.1), supplier_id: 'supplier-1' })

    expect(await run({ from })).toEqual({ success: false, error: 'This live session is outside its 12-hour start window.' })
    expect(createLiveInput).not.toHaveBeenCalled()
  })

  it.each(['Live', 'Ended', 'Expired'])('session in state %s: rejected with its status, no Cloudflare call', async (status) => {
    const { from } = userClient({ ...SCHEDULED, status, supplier_id: 'supplier-1' })

    expect(await run({ from })).toEqual({
      success: false,
      error: `This live session is not Scheduled (current status: ${status}).`,
    })
    expect(createLiveInput).not.toHaveBeenCalled()
  })

  it.each([
    ['no profile', null, 'No business profile found for this account.'],
    ['a reseller', { ...VERIFIED, role: 'reseller' }, 'Only suppliers can start live sessions.'],
    ['an unverified supplier', { ...VERIFIED, supplier_verification_status: 'Pending' }, 'Your supplier account must be verified before starting a live session.'],
  ])('%s: rejected before any lookup', async (_name, profile, error) => {
    vi.mocked(getProfileById).mockResolvedValue(profile as never)
    const { from } = userClient({ ...SCHEDULED, supplier_id: 'supplier-1' })

    expect(await run({ from })).toEqual({ success: false, error })
    expect(from).not.toHaveBeenCalled()
  })

  it('no published listing: rejected before the session lookup', async () => {
    vi.mocked(hasPublishedListing).mockResolvedValue(false)
    const { from } = userClient({ ...SCHEDULED, supplier_id: 'supplier-1' })

    expect(await run({ from })).toEqual({
      success: false,
      error: 'You need at least one published listing before you can go live.',
    })
    expect(from).not.toHaveBeenCalled()
  })

  it('Cloudflare failure: stays Scheduled, nothing updated', async () => {
    vi.mocked(createLiveInput).mockRejectedValue(new Error('cloudflare down'))
    const { from } = userClient({ ...SCHEDULED, supplier_id: 'supplier-1' })

    expect(await run({ from })).toEqual({ success: false, error: 'The live broadcast could not be created. Please try again.' })
    expect(createServiceRoleClient).not.toHaveBeenCalled()
  })

  it.each([
    ['database error', { data: null, error: { message: 'update failed' } }],
    ['no row matched (raced, or window closed)', { data: [], error: null }],
  ])('%s: the new live input is cleaned up', async (_name, updateResult) => {
    const { from } = userClient({ ...SCHEDULED, supplier_id: 'supplier-1' })
    serviceClient(updateResult)

    expect(await run({ from })).toEqual({
      success: false,
      error:
        'This live session could not be started. It may not exist, may not belong to you, may not currently be scheduled, or may be outside its 12-hour start window.',
    })
    expect(deleteLiveInput).toHaveBeenCalledWith('cf-uid-1')
  })

  it('a Scheduled session that already has a live input (defensive): reuses it, blank ingest, no cleanup on failure', async () => {
    const { from } = userClient({ ...SCHEDULED, cloudflare_stream_id: 'cf-existing', supplier_id: 'supplier-1' } as never)
    const { update } = serviceClient({ data: [], error: null })

    const result = await run({ from })

    expect(createLiveInput).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ cloudflare_stream_id: 'cf-existing' }))
    expect(result.success).toBe(false)
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })
})
