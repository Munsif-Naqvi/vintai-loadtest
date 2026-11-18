import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/features/listings/queries/has-published-listing', () => ({ hasPublishedListing: vi.fn() }))
vi.mock('@/lib/cloudflare/stream', () => ({ createLiveInput: vi.fn(), deleteLiveInput: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))

import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { hasPublishedListing } from '../../../features/listings/queries/has-published-listing'
import { createLiveInput, deleteLiveInput } from '../../../lib/cloudflare/stream'
import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { goLiveNowCore } from '../server/go-live-now-core'

const NOW = '2026-10-12T10:00:00.000Z'
const VERIFIED = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
const INGEST = {
  rtmpsUrl: 'rtmps://live.example/',
  rtmpsStreamKey: 'rtmps-key',
  rtmpUrl: 'rtmp://live.example/',
  rtmpStreamKey: 'rtmp-key',
  webRtcPublishUrl: 'https://customer-x.cloudflarestream.com/key/webRTC/publish',
  hlsManifestUrl: '',
  webRtcPlaybackUrl: 'https://customer-x.cloudflarestream.com/uid/webRTC/play',
}

function serviceClient(insertResult: { data: unknown; error: unknown } = { data: { id: 'session-new' }, error: null }) {
  const select = vi.fn(() => ({ single: () => Promise.resolve(insertResult) }))
  const insert = vi.fn(() => ({ select }))
  const client = { from: vi.fn(() => ({ insert })) }
  vi.mocked(createServiceRoleClient).mockReturnValue(client as never)
  return { client, insert, select }
}

const userClient = { from: vi.fn(), rpc: vi.fn(), auth: { getUser: vi.fn() } }
const run = (title: unknown, userId = 'supplier-1') =>
  goLiveNowCore({ supabase: userClient as never, user: { id: userId } }, { title })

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

describe('goLiveNowCore (shared core)', () => {
  it('verified supplier with a published listing: creates the input, inserts a Live session, returns its id and ingest', async () => {
    const { client, insert, select } = serviceClient()

    const result = await run('  Friday Drop  ')

    expect(result).toEqual({ success: true, sessionId: 'session-new', ingest: INGEST })
    expect(hasPublishedListing).toHaveBeenCalledWith(userClient, 'supplier-1')
    expect(createLiveInput).toHaveBeenCalledWith(`live-session-supplier-1-${Date.parse(NOW)}`)
    expect(client.from).toHaveBeenCalledWith('live_sessions')
    expect(insert).toHaveBeenCalledWith({
      supplier_id: 'supplier-1',
      title: 'Friday Drop',
      status: 'Live',
      scheduled_start_at: NOW,
      started_at: NOW,
      cloudflare_stream_id: 'cf-uid-1',
      webrtc_playback_url: 'https://customer-x.cloudflarestream.com/uid/webRTC/play',
    })
    expect(select).toHaveBeenCalledWith('id')
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })

  it('the session is created for ctx.user only (never a client-supplied supplier)', async () => {
    const { insert } = serviceClient()

    await run('Drop', 'supplier-7')

    expect(getProfileById).toHaveBeenCalledWith(userClient, 'supplier-7')
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ supplier_id: 'supplier-7' }))
  })

  it.each([
    ['empty', '', 'Title is required.'],
    ['whitespace only', '   ', 'Title is required.'],
    ['missing (null from FormData)', null, expect.any(String)],
    ['over 200 characters', 'x'.repeat(201), expect.any(String)],
  ])('invalid title (%s): rejected before any lookup or Cloudflare call', async (_name, title, error) => {
    const result = await run(title)

    expect(result).toEqual({ success: false, error })
    expect(getProfileById).not.toHaveBeenCalled()
    expect(createLiveInput).not.toHaveBeenCalled()
  })

  it.each([
    ['no profile', null, 'No business profile found for this account.'],
    ['a reseller', { ...VERIFIED, role: 'reseller' }, 'Only suppliers can go live.'],
    ['an unverified (Pending) supplier', { ...VERIFIED, supplier_verification_status: 'Pending' }, 'Your supplier account must be verified before going live.'],
    ['a rejected supplier', { ...VERIFIED, supplier_verification_status: 'Rejected' }, 'Your supplier account must be verified before going live.'],
  ])('%s: rejected before the listing gate and Cloudflare', async (_name, profile, error) => {
    vi.mocked(getProfileById).mockResolvedValue(profile as never)

    expect(await run('Drop')).toEqual({ success: false, error })
    expect(hasPublishedListing).not.toHaveBeenCalled()
    expect(createLiveInput).not.toHaveBeenCalled()
  })

  it('supplier without a published listing: rejected before any Cloudflare call', async () => {
    vi.mocked(hasPublishedListing).mockResolvedValue(false)

    expect(await run('Drop')).toEqual({
      success: false,
      error: 'You need at least one published listing before you can go live.',
    })
    expect(createLiveInput).not.toHaveBeenCalled()
    expect(createServiceRoleClient).not.toHaveBeenCalled()
  })

  it('Cloudflare failure: nothing inserted', async () => {
    vi.mocked(createLiveInput).mockRejectedValue(new Error('cloudflare down'))

    expect(await run('Drop')).toEqual({
      success: false,
      error: 'The live broadcast could not be created. Please try again.',
    })
    expect(createServiceRoleClient).not.toHaveBeenCalled()
  })

  it('database failure: the new live input is cleaned up and no session id is returned', async () => {
    serviceClient({ data: null, error: { message: 'insert failed' } })

    expect(await run('Drop')).toEqual({ success: false, error: 'The live session could not be created.' })
    expect(deleteLiveInput).toHaveBeenCalledWith('cf-uid-1')
  })

  it('database failure with a failing cleanup: same error, cleanup failure logged', async () => {
    serviceClient({ data: null, error: { message: 'insert failed' } })
    vi.mocked(deleteLiveInput).mockRejectedValue(new Error('cloudflare down'))

    expect(await run('Drop')).toEqual({ success: false, error: 'The live session could not be created.' })
    expect(console.error).toHaveBeenCalledWith(
      'Failed to clean up orphaned Cloudflare live input cf-uid-1 after a failed go-live-now insert for supplier supplier-1.'
    )
  })

  it('insert returns no row: treated as a failure, with cleanup', async () => {
    serviceClient({ data: null, error: null })

    expect(await run('Drop')).toEqual({ success: false, error: 'The live session could not be created.' })
    expect(deleteLiveInput).toHaveBeenCalledWith('cf-uid-1')
  })
})
