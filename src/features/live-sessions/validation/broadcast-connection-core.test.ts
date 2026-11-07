import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/lib/cloudflare/stream', () => ({ getLiveInput: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))

import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getLiveInput } from '../../../lib/cloudflare/stream'
import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { getBroadcastConnectionCore } from '../server/broadcast-connection-core'

const VERIFIED = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
const WHIP_URL = 'https://customer-x.cloudflarestream.com/secret-key/webRTC/publish'
const NOT_FOUND = 'This live session does not exist, does not belong to you, or is not currently live.'

// A live_sessions table honouring the .eq filters, like PostgREST + RLS.
function supabaseWith(row: { supplier_id: string; status: string; cloudflare_stream_id: string | null } | null) {
  const filters: Record<string, unknown> = {}
  const select = vi.fn()
  const chain = {
    eq: vi.fn((col: string, val: unknown) => {
      filters[col] = val
      return chain
    }),
    single: vi.fn(async () => {
      const r = row ? { id: 's1', ...row } : null
      return r && Object.entries(filters).every(([k, v]) => (r as Record<string, unknown>)[k] === v)
        ? { data: { cloudflare_stream_id: r.cloudflare_stream_id }, error: null }
        : { data: null, error: { code: 'PGRST116' } }
    }),
  }
  select.mockReturnValue(chain)
  return { from: vi.fn(() => ({ select })), select, chain }
}

const OWNED_LIVE = { supplier_id: 'supplier-1', status: 'Live', cloudflare_stream_id: 'cf-uid-1' }
const run = (supabase: unknown, userId = 'supplier-1') =>
  getBroadcastConnectionCore({ supabase: supabase as never, user: { id: userId } }, 's1')

beforeEach(() => {
  vi.mocked(getProfileById).mockReset().mockResolvedValue(VERIFIED as never)
  vi.mocked(getLiveInput).mockReset().mockResolvedValue({
    uid: 'cf-uid-1',
    ingest: {
      rtmpsUrl: 'rtmps://x',
      rtmpsStreamKey: 'rtmps-secret',
      rtmpUrl: 'rtmp://x',
      rtmpStreamKey: 'rtmp-secret',
      webRtcPublishUrl: WHIP_URL,
      hlsManifestUrl: '',
      webRtcPlaybackUrl: '',
    },
  })
})

describe('getBroadcastConnectionCore (shared core)', () => {
  it('verified owner of a Live session: only the WHIP URL, never RTMP credentials', async () => {
    const supabase = supabaseWith(OWNED_LIVE)

    const result = await run(supabase)

    expect(result).toEqual({ success: true, webRtcPublishUrl: WHIP_URL })
    expect(JSON.stringify(result)).not.toMatch(/rtmp/i)
    expect(getLiveInput).toHaveBeenCalledWith('cf-uid-1')
  })

  it('reads the session as the user with owner, id and Live filters (no service role)', async () => {
    const supabase = supabaseWith(OWNED_LIVE)

    await run(supabase)

    expect(supabase.from).toHaveBeenCalledWith('live_sessions')
    expect(supabase.select).toHaveBeenCalledWith('cloudflare_stream_id')
    expect(supabase.chain.eq).toHaveBeenCalledWith('id', 's1')
    expect(supabase.chain.eq).toHaveBeenCalledWith('supplier_id', 'supplier-1')
    expect(supabase.chain.eq).toHaveBeenCalledWith('status', 'Live')
    expect(createServiceRoleClient).not.toHaveBeenCalled()
  })

  it.each([
    ['no profile', null, 'No business profile found for this account.'],
    ['a reseller', { ...VERIFIED, role: 'reseller' }, 'Only suppliers can broadcast.'],
    ['an unverified supplier', { ...VERIFIED, supplier_verification_status: 'Pending' }, 'Your supplier account must be verified before broadcasting.'],
  ])('%s: rejected before any lookup', async (_name, profile, error) => {
    vi.mocked(getProfileById).mockResolvedValue(profile as never)
    const supabase = supabaseWith(OWNED_LIVE)

    expect(await run(supabase)).toEqual({ success: false, error })
    expect(supabase.from).not.toHaveBeenCalled()
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it.each([
    ['owned by another supplier', { ...OWNED_LIVE, supplier_id: 'supplier-2' }],
    ['Scheduled (not Live yet)', { ...OWNED_LIVE, status: 'Scheduled' }],
    ['Ended', { ...OWNED_LIVE, status: 'Ended' }],
    ['Expired', { ...OWNED_LIVE, status: 'Expired' }],
    ['missing', null],
  ])('session %s: one not-found message, no Cloudflare call', async (_name, row) => {
    const supabase = supabaseWith(row)

    expect(await run(supabase)).toEqual({ success: false, error: NOT_FOUND })
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('Live session without a live input: rejected', async () => {
    expect(await run(supabaseWith({ ...OWNED_LIVE, cloudflare_stream_id: null }))).toEqual({
      success: false,
      error: 'This live session has no associated broadcast.',
    })
  })

  it('Cloudflare lookup failure: retryable error', async () => {
    vi.mocked(getLiveInput).mockRejectedValue(new Error('cloudflare down'))

    expect(await run(supabaseWith(OWNED_LIVE))).toEqual({
      success: false,
      error: 'Broadcast connection details could not be retrieved right now. Please try again.',
    })
  })

  it('Cloudflare returns no WHIP URL: browser broadcasting unavailable', async () => {
    vi.mocked(getLiveInput).mockResolvedValue({
      uid: 'cf-uid-1',
      ingest: { rtmpsUrl: 'x', rtmpsStreamKey: 'x', rtmpUrl: 'x', rtmpStreamKey: 'x', webRtcPublishUrl: '', hlsManifestUrl: '', webRtcPlaybackUrl: '' },
    })

    expect(await run(supabaseWith(OWNED_LIVE))).toEqual({
      success: false,
      error: 'Browser broadcasting is not available for this session.',
    })
  })
})
