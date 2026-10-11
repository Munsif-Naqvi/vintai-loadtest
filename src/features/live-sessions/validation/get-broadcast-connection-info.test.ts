import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/lib/cloudflare/stream', () => ({ getLiveInput: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getLiveInput } from '../../../lib/cloudflare/stream'
import { getBroadcastConnectionInfo } from '../queries/get-broadcast-connection-info'

const VERIFIED_SUPPLIER = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
const RESELLER = { id: 'reseller-1', role: 'reseller', supplier_verification_status: 'NotApplied' }
const UNVERIFIED_SUPPLIER = { id: 'supplier-3', role: 'supplier', supplier_verification_status: 'Pending' }

function makeSupabase(selectResult: { data: unknown; error: unknown }, ownerId = 'supplier-1') {
  const auth = { getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId } } }) }
  const chain: any = {
    eq: () => chain,
    single: () => Promise.resolve(selectResult),
  }
  const from = vi.fn(() => ({ select: () => chain }))
  return { auth, from }
}

beforeEach(() => {
  vi.mocked(getProfileById).mockReset()
  vi.mocked(getLiveInput).mockReset()
})

describe('getBroadcastConnectionInfo — returns only the WHIP URL, never RTMPS credentials', () => {
  it('returns webRtcPublishUrl for the supplier\'s own Live session', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getLiveInput).mockResolvedValue({
      uid: 'cf-uid-1',
      ingest: {
        rtmpsUrl: 'rtmps://should-not-be-returned',
        rtmpsStreamKey: 'should-not-be-returned',
        rtmpUrl: 'rtmp://should-not-be-returned',
        rtmpStreamKey: 'should-not-be-returned',
        webRtcPublishUrl: 'https://customer-x.cloudflarestream.com/cf-uid-1/webRTC/publish',
      },
    } as any)

    const supabase = makeSupabase({ data: { cloudflare_stream_id: 'cf-uid-1' }, error: null })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getBroadcastConnectionInfo('session-1')

    expect(result).toEqual({
      success: true,
      webRtcPublishUrl: 'https://customer-x.cloudflarestream.com/cf-uid-1/webRTC/publish',
    })
    // Explicitly confirm no RTMPS field leaks into the returned shape.
    expect(result).not.toHaveProperty('ingest')
    expect(JSON.stringify(result)).not.toContain('should-not-be-returned')
  })

  it('rejects a session belonging to another supplier without leaking existence', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)

    const supabase = makeSupabase({ data: null, error: { message: 'not found' } })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getBroadcastConnectionInfo('someone-elses-session')

    expect(result.success).toBe(false)
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('rejects a non-Live session', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)

    // status = 'Live' is part of the query condition — an Ended session
    // simply produces no matching row, same as a nonexistent one.
    const supabase = makeSupabase({ data: null, error: { message: 'not found' } })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getBroadcastConnectionInfo('ended-session')

    expect(result.success).toBe(false)
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('rejects a reseller before touching Cloudflare', async () => {
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    const supabase = makeSupabase({ data: null, error: null })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getBroadcastConnectionInfo('session-1')

    expect(result.success).toBe(false)
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('rejects an unverified supplier before touching Cloudflare', async () => {
    vi.mocked(getProfileById).mockResolvedValue(UNVERIFIED_SUPPLIER as any)
    const supabase = makeSupabase({ data: null, error: null })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getBroadcastConnectionInfo('session-1')

    expect(result.success).toBe(false)
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('rejects when the live input has no webRtcPublishUrl', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getLiveInput).mockResolvedValue({
      uid: 'cf-uid-1',
      ingest: {
        rtmpsUrl: '', rtmpsStreamKey: '', rtmpUrl: '', rtmpStreamKey: '', webRtcPublishUrl: '',
      },
    } as any)

    const supabase = makeSupabase({ data: { cloudflare_stream_id: 'cf-uid-1' }, error: null })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getBroadcastConnectionInfo('session-1')

    expect(result.success).toBe(false)
  })

  it('returns a generic error on Cloudflare lookup failure', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getLiveInput).mockRejectedValue(new Error('cloudflare unreachable'))

    const supabase = makeSupabase({ data: { cloudflare_stream_id: 'cf-uid-1' }, error: null })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getBroadcastConnectionInfo('session-1')

    expect(result.success).toBe(false)
  })
})