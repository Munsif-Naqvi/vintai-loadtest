import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('../queries/get-presenting-context', () => ({ getActivePresentation: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getActivePresentation } from '@/features/presentations/queries/get-presenting-context'
import { startLiveGradingJob } from '../actions/start-live-grading-job'

const VERIFIED_SUPPLIER = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
const UNVERIFIED_SUPPLIER = { id: 'supplier-2', role: 'supplier', supplier_verification_status: 'Pending' }
const RESELLER = { id: 'reseller-1', role: 'reseller', supplier_verification_status: 'NotApplied' }

function makeSupabase(options: {
  existingActiveJobs?: { id: string }[]
  rpcData?: unknown
  rpcError?: unknown
}) {
  const auth = { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'supplier-1' } } }) }

  const selectChain: any = {
    eq: () => selectChain,
    in: () => selectChain,
    limit: () => Promise.resolve({ data: options.existingActiveJobs ?? [] }),
  }

  const from = vi.fn(() => ({ select: () => selectChain }))
  const rpc = vi.fn().mockResolvedValue({ data: options.rpcData ?? null, error: options.rpcError ?? null })

  return { auth, from, rpc }
}

beforeEach(() => {
  vi.mocked(getProfileById).mockReset()
  vi.mocked(getActivePresentation).mockReset()
})

describe('startLiveGradingJob', () => {
  it('rejects a reseller before touching the database', async () => {
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    const supabase = makeSupabase({})
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveGradingJob('session-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(getActivePresentation).not.toHaveBeenCalled()
  })

  it('rejects an unverified supplier before touching the database', async () => {
    vi.mocked(getProfileById).mockResolvedValue(UNVERIFIED_SUPPLIER as any)
    const supabase = makeSupabase({})
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveGradingJob('session-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(getActivePresentation).not.toHaveBeenCalled()
  })

  it('rejects when there is no active Presentation', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getActivePresentation).mockResolvedValue(null)
    const supabase = makeSupabase({})
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveGradingJob('session-1', null, new FormData())

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toContain('No listing is currently being presented')
    }
  })

  it('prevents starting a duplicate grading job when one is already Pending/Processing for the active Presentation', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getActivePresentation).mockResolvedValue({ id: 'presentation-A', listing_id: 'listing-1' } as any)
    const supabase = makeSupabase({ existingActiveJobs: [{ id: 'existing-job' }] })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveGradingJob('session-1', null, new FormData())

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toContain('already in progress')
    }
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('creates the grading job and returns gradingJobId + presentationId WITHOUT redirecting, when no duplicate exists', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getActivePresentation).mockResolvedValue({ id: 'presentation-A', listing_id: 'listing-1' } as any)
    const supabase = makeSupabase({
      existingActiveJobs: [],
      rpcData: [{ grading_job_id: 'job-123' }],
    })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveGradingJob('session-1', null, new FormData())

    expect(result).toEqual({
      success: true,
      gradingJobId: 'job-123',
      presentationId: 'presentation-A',
    })
    expect(supabase.rpc).toHaveBeenCalledWith('create_grading_job', {
      p_live_session_id: 'session-1',
    })
  })

  it('surfaces a generic error when the RPC itself fails (e.g. session no longer Live)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getActivePresentation).mockResolvedValue({ id: 'presentation-A', listing_id: 'listing-1' } as any)
    const supabase = makeSupabase({ existingActiveJobs: [], rpcError: { message: 'not live' } })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await startLiveGradingJob('session-1', null, new FormData())

    expect(result.success).toBe(false)
  })
})