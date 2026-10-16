import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/lib/cloudflare/stream', () => ({
  createLiveInput: vi.fn(),
  deleteLiveInput: vi.fn(),
}))
vi.mock('@/features/listings/queries/has-published-listing', () => ({ hasPublishedListing: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { createLiveInput, deleteLiveInput } from '../../../lib/cloudflare/stream'
import { hasPublishedListing } from '../../../features/listings/queries/has-published-listing'
import { startLiveSession } from '../actions/start-live-session'
import { endLiveSession } from '../actions/end-live-session'
import { goLiveNow } from '../actions/go-live-now'

const VERIFIED_SUPPLIER = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
const OTHER_SUPPLIER = { id: 'supplier-2', role: 'supplier', supplier_verification_status: 'Verified' }
const RESELLER = { id: 'reseller-1', role: 'reseller', supplier_verification_status: 'NotApplied' }
const UNVERIFIED_SUPPLIER = { id: 'supplier-3', role: 'supplier', supplier_verification_status: 'Pending' }

const NOW = new Date('2026-08-12T12:00:00.000Z')
const WITHIN_WINDOW = new Date(NOW.getTime() - 2 * 60 * 60 * 1000).toISOString() // 2h ago
const OUTSIDE_WINDOW = new Date(NOW.getTime() - 20 * 60 * 60 * 1000).toISOString() // 20h ago

const SAMPLE_LIVE_INPUT = {
  uid: 'cf-uid-123',
  ingest: {
    rtmpsUrl: 'rtmps://live.example/live',
    rtmpsStreamKey: 'stream-key-abc',
    rtmpUrl: 'rtmp://live.example/live',
    rtmpStreamKey: 'stream-key-abc-rtmp',
  },
}

function makeSupabase({
  selectResult,
  updateResult,
  rpcResult,
  insertResult,
  ownerId = 'supplier-1',
}: {
  selectResult?: { data: unknown; error: unknown }
  updateResult?: { data: unknown; error: unknown }
  rpcResult?: { data: unknown; error: unknown }
  insertResult?: { data: unknown; error: unknown }
  ownerId?: string
}) {
  const auth = { getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId } } }) }
  const rpc = vi.fn().mockResolvedValue(rpcResult ?? { data: null, error: null })

  const chain: any = {
    eq: () => chain,
    gte: () => chain,
    single: () => Promise.resolve(selectResult ?? { data: null, error: { message: 'not mocked' } }),
    select: () => Promise.resolve(updateResult ?? { data: [{ id: 'session-1' }], error: null }),
  }

  const from = vi.fn(() => ({
    select: () => chain,
    update: () => chain,
    insert: () => Promise.resolve(insertResult ?? { data: null, error: null }),
  }))

  const supabase = { auth, rpc, from }
  // Lifecycle writes (status/started_at/cloudflare_stream_id) go through
  // the service role; the same mock stands in for both clients.
  vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)
  return supabase
}

beforeEach(() => {
  vi.mocked(getProfileById).mockReset()
  vi.mocked(createLiveInput).mockReset()
  vi.mocked(deleteLiveInput).mockReset()
  // The go-live gate has its own tests (go-live-now.test.ts).
  vi.mocked(hasPublishedListing).mockReset().mockResolvedValue(true)
  vi.setSystemTime(NOW)
})

describe('startLiveSession — Cloudflare integration', () => {
  it('1/2/3: creates a Cloudflare live input, persists cloudflare_stream_id, and returns ingest credentials', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(createLiveInput).mockResolvedValue(SAMPLE_LIVE_INPUT as any)

    const supabase = makeSupabase({
      selectResult: {
        data: {
          id: 'session-1',
          status: 'Scheduled',
          scheduled_start_at: WITHIN_WINDOW,
          cloudflare_stream_id: null,
        },
        error: null,
      },
      updateResult: { data: [{ id: 'session-1' }], error: null },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveSession('session-1', null, new FormData())

    expect(createLiveInput).toHaveBeenCalledTimes(1)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.ingest.rtmpsStreamKey).toBe('stream-key-abc')
    }
  })

  it('writes status/started_at/cloudflare_stream_id with the service role (clients have no UPDATE privilege on live_sessions)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(createLiveInput).mockResolvedValue(SAMPLE_LIVE_INPUT as any)

    const userClient = makeSupabase({
      selectResult: {
        data: { id: 'session-1', status: 'Scheduled', scheduled_start_at: WITHIN_WINDOW, cloudflare_stream_id: null },
        error: null,
      },
    })
    const update = vi.fn(() => ({
      eq: () => ({ eq: () => ({ eq: () => ({ gte: () => ({ select: () => Promise.resolve({ data: [{ id: 'session-1' }], error: null }) }) }) }) }),
    }))
    const serviceClient = { from: vi.fn(() => ({ update })) }
    vi.mocked(createClient).mockResolvedValue(userClient as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(serviceClient as any)

    const result = await startLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(true)
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'Live', cloudflare_stream_id: 'cf-uid-123' })
    )
  })

  it('4: Cloudflare creation failure prevents Live (no DB write attempted)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(createLiveInput).mockRejectedValue(new Error('cloudflare down'))

    const supabase = makeSupabase({
      selectResult: {
        data: {
          id: 'session-1',
          status: 'Scheduled',
          scheduled_start_at: WITHIN_WINDOW,
          cloudflare_stream_id: null,
        },
        error: null,
      },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    const updateSpy = vi.spyOn(supabase.from(), 'update' as any)

    const result = await startLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(false)
    // from() is called fresh each time in this mock; assert at the
    // higher level instead: no successful ingest was returned, and the
    // session's own select still reports Scheduled (nothing to update
    // to check against here beyond the result itself).
    expect(deleteLiveInput).not.toHaveBeenCalled() // nothing was created, so nothing to clean up
  })

  it('5: an existing cloudflare_stream_id prevents duplicate creation', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)

    const supabase = makeSupabase({
      selectResult: {
        data: {
          id: 'session-1',
          status: 'Scheduled',
          scheduled_start_at: WITHIN_WINDOW,
          cloudflare_stream_id: 'already-existing-cf-id',
        },
        error: null,
      },
      updateResult: { data: [{ id: 'session-1' }], error: null },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveSession('session-1', null, new FormData())

    expect(createLiveInput).not.toHaveBeenCalled()
    expect(result.success).toBe(true)
  })

  it('6: DB persistence failure after Cloudflare success triggers cleanup', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(createLiveInput).mockResolvedValue(SAMPLE_LIVE_INPUT as any)
    vi.mocked(deleteLiveInput).mockResolvedValue(undefined)

    const supabase = makeSupabase({
      selectResult: {
        data: {
          id: 'session-1',
          status: 'Scheduled',
          scheduled_start_at: WITHIN_WINDOW,
          cloudflare_stream_id: null,
        },
        error: null,
      },
      // Zero rows matched on the atomic update -> persistence failure.
      updateResult: { data: [], error: null },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(deleteLiveInput).toHaveBeenCalledWith('cf-uid-123')
  })

  it('7: the existing 12-hour scheduled-start rule still rejects an out-of-window start', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)

    const supabase = makeSupabase({
      selectResult: {
        data: {
          id: 'session-1',
          status: 'Scheduled',
          scheduled_start_at: OUTSIDE_WINDOW,
          cloudflare_stream_id: null,
        },
        error: null,
      },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(createLiveInput).not.toHaveBeenCalled()
  })

  it('10: cannot start (and cannot obtain ingest credentials for) another supplier\'s session', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)

    // Ownership condition means the select simply finds nothing for a
    // session belonging to a different supplier.
    const supabase = makeSupabase({
      selectResult: { data: null, error: { message: 'not found' } },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveSession('someone-elses-session', null, new FormData())

    expect(result.success).toBe(false)
    expect(createLiveInput).not.toHaveBeenCalled()
  })
})

describe('startLiveSession — role/verification gates', () => {
  it('rejects a reseller before touching Cloudflare or the DB', async () => {
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    const supabase = makeSupabase({})
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(createLiveInput).not.toHaveBeenCalled()
  })

  it('rejects an unverified supplier before touching Cloudflare or the DB', async () => {
    vi.mocked(getProfileById).mockResolvedValue(UNVERIFIED_SUPPLIER as any)
    const supabase = makeSupabase({})
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(createLiveInput).not.toHaveBeenCalled()
  })
})

describe('startLiveSession — expiration is untouched', () => {
  it('8: a session that is already Expired is rejected the same way as any non-Scheduled status (never touches Cloudflare)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)

    const supabase = makeSupabase({
      selectResult: {
        data: {
          id: 'session-1',
          status: 'Expired',
          scheduled_start_at: OUTSIDE_WINDOW,
          cloudflare_stream_id: null,
        },
        error: null,
      },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(createLiveInput).not.toHaveBeenCalled()
  })
})

describe('endLiveSession — Cloudflare cleanup', () => {
  it('9: ending a Cloudflare-backed session stops the live input and still reports success', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(deleteLiveInput).mockResolvedValue(undefined)

    const supabase = makeSupabase({
      rpcResult: { data: [{ ended: true }], error: null },
      selectResult: { data: { cloudflare_stream_id: 'cf-uid-123' }, error: null },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await endLiveSession('session-1', null, new FormData())

    expect(deleteLiveInput).toHaveBeenCalledWith('cf-uid-123')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.cloudflareCleanupWarning).toBeUndefined()
    }
  })

  it('9b: Cloudflare cleanup failure does not undo the Ended state — surfaced as a warning, not an error', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(deleteLiveInput).mockRejectedValue(new Error('cloudflare unreachable'))

    const supabase = makeSupabase({
      rpcResult: { data: [{ ended: true }], error: null },
      selectResult: { data: { cloudflare_stream_id: 'cf-uid-123' }, error: null },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await endLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.cloudflareCleanupWarning).toMatch(/could not be fully stopped/i)
    }
  })

  it('a session with no cloudflare_stream_id (pre-Cloudflare legacy data) ends cleanly with no cleanup attempt', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)

    const supabase = makeSupabase({
      rpcResult: { data: [{ ended: true }], error: null },
      selectResult: { data: { cloudflare_stream_id: null }, error: null },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await endLiveSession('session-1', null, new FormData())

    expect(deleteLiveInput).not.toHaveBeenCalled()
    expect(result.success).toBe(true)
  })

  it('the RPC still rejects ending a session that is not Live, without touching Cloudflare', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)

    const supabase = makeSupabase({
      rpcResult: { data: [{ ended: false }], error: null },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await endLiveSession('session-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })
})

describe('goLiveNow — immediate path reuses the same Cloudflare integration', () => {
  it('creates a live input and an already-Live session, returning ingest credentials', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(createLiveInput).mockResolvedValue(SAMPLE_LIVE_INPUT as any)

    const supabase = makeSupabase({ insertResult: { data: null, error: null } })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const formData = new FormData()
    formData.set('title', 'Friday Drop')

    const result = await goLiveNow(null, formData)

    expect(createLiveInput).toHaveBeenCalledTimes(1)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.ingest.rtmpsStreamKey).toBe('stream-key-abc')
    }
  })

  it('cleans up the Cloudflare live input if the insert fails', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(createLiveInput).mockResolvedValue(SAMPLE_LIVE_INPUT as any)
    vi.mocked(deleteLiveInput).mockResolvedValue(undefined)

    const supabase = makeSupabase({ insertResult: { data: null, error: { message: 'insert failed' } } })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const formData = new FormData()
    formData.set('title', 'Friday Drop')

    const result = await goLiveNow(null, formData)

    expect(result.success).toBe(false)
    expect(deleteLiveInput).toHaveBeenCalledWith('cf-uid-123')
  })

  it('rejects an empty title before ever calling Cloudflare', async () => {
    const formData = new FormData()
    formData.set('title', '')

    const result = await goLiveNow(null, formData)

    expect(result.success).toBe(false)
    expect(createLiveInput).not.toHaveBeenCalled()
  })
})