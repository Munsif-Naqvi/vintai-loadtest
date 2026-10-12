import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/features/presentations/queries/get-presenting-context', () => ({ getActivePresentation: vi.fn() }))
vi.mock('../realtime/publish-to-live-session-channel', () => ({ publishToLiveSessionChannel: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getActivePresentation } from '../../../features/presentations/queries/get-presenting-context'
import { publishToLiveSessionChannel } from '../realtime/publish-to-live-session-channel'
import { startLiveGradingJob } from '../actions/start-live-grading-job'

const VERIFIED_SUPPLIER = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
 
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
  vi.mocked(publishToLiveSessionChannel).mockReset()
})
 
describe('startLiveGradingJob — grading_started broadcast (reseller live-viewer integration)', () => {
  it('broadcasts grading_started with the correct presentationId after a successful job creation', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getActivePresentation).mockResolvedValue({ id: 'presentation-A', listing_id: 'listing-1' } as any)
    const supabase = makeSupabase({ existingActiveJobs: [], rpcData: [{ grading_job_id: 'job-123' }] })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.mocked(publishToLiveSessionChannel).mockResolvedValue(undefined)
 
    const result = await startLiveGradingJob('session-1', null, new FormData())
 
    expect(result).toEqual({ success: true, gradingJobId: 'job-123', presentationId: 'presentation-A' })
    expect(publishToLiveSessionChannel).toHaveBeenCalledWith(
      supabase,
      'session-1',
      'grading_started',
      { presentationId: 'presentation-A' }
    )
  })
 
  it('a broadcast failure does not affect the action\'s own success response', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getActivePresentation).mockResolvedValue({ id: 'presentation-A', listing_id: 'listing-1' } as any)
    const supabase = makeSupabase({ existingActiveJobs: [], rpcData: [{ grading_job_id: 'job-123' }] })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.mocked(publishToLiveSessionChannel).mockRejectedValue(new Error('realtime unreachable'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
 
    const result = await startLiveGradingJob('session-1', null, new FormData())
 
    expect(result.success).toBe(true)
  })
 
  it('does NOT broadcast when there is no active presentation (existing gating, unaffected)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getActivePresentation).mockResolvedValue(null)
    const supabase = makeSupabase({})
    vi.mocked(createClient).mockResolvedValue(supabase as any)
 
    const result = await startLiveGradingJob('session-1', null, new FormData())
 
    expect(result.success).toBe(false)
    expect(publishToLiveSessionChannel).not.toHaveBeenCalled()
  })
 
  it('does NOT broadcast when a duplicate grading job is already in progress (existing duplicate-prevention, unaffected)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getActivePresentation).mockResolvedValue({ id: 'presentation-A', listing_id: 'listing-1' } as any)
    const supabase = makeSupabase({ existingActiveJobs: [{ id: 'existing-job' }] })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
 
    const result = await startLiveGradingJob('session-1', null, new FormData())
 
    expect(result.success).toBe(false)
    expect(publishToLiveSessionChannel).not.toHaveBeenCalled()
  })
})