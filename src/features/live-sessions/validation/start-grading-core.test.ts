import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/features/presentations/queries/get-presenting-context', () => ({ getActivePresentation: vi.fn() }))
// Viewers are told through the session's live room; safely() is the real
// one, so a room failure is still logged rather than thrown.
vi.mock('../realtime/live-room', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../realtime/live-room')>()),
  publishGradingToRoom: vi.fn(),
}))

import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getActivePresentation } from '../../../features/presentations/queries/get-presenting-context'
import { publishGradingToRoom } from '../realtime/live-room'
import { startGradingJobCore } from '../server/start-grading-core'

const VERIFIED = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
const GENERIC = 'Grading could not be started. The session may not be live, or no listing is currently being presented.'
const IN_PROGRESS = 'A grading inspection is already in progress for this item.'

interface Db {
  session: { id: string; supplier_id: string; status: string; overCap?: boolean }
  activePresentationId: string | null
  jobs: Array<{ id: string; presentation_id: string; status: string }>
}

// A client whose grading_jobs read and create_grading_job() follow the real
// RPC (20261012210229_broadcast_lifecyle_deadlines.sql): ownership by
// auth.uid(), Live, the 60-minute cap, an active presentation, and one
// active job per presentation, checked and inserted atomically.
function clientFor(db: Db, authUid: string) {
  let seq = 0
  const rpc = vi.fn(async (_fn: string, args: { p_live_session_id: string }) => {
    const s = db.session
    if (s.id !== args.p_live_session_id || s.supplier_id !== authUid) {
      return { data: null, error: { message: 'Live session not found or not accessible.' } }
    }
    if (s.status !== 'Live') return { data: null, error: { message: 'This live session is not currently live.' } }
    if (s.overCap) return { data: null, error: { message: 'This live session has reached its maximum duration.' } }
    if (!db.activePresentationId) return { data: null, error: { message: 'No listing is currently being presented.' } }
    if (db.jobs.some((j) => j.presentation_id === db.activePresentationId && ['Pending', 'Processing'].includes(j.status))) {
      return { data: null, error: { message: IN_PROGRESS } }
    }
    const id = `job-${++seq}`
    db.jobs.push({ id, presentation_id: db.activePresentationId, status: 'Pending' })
    return { data: [{ grading_job_id: id }], error: null }
  })
  const activeJobsQuery = (presentationId: string) => ({
    in: () => ({
      limit: async () => ({
        data: db.jobs.filter((j) => j.presentation_id === presentationId && ['Pending', 'Processing'].includes(j.status)).map((j) => ({ id: j.id })),
        error: null,
      }),
    }),
  })
  const from = vi.fn(() => ({ select: () => ({ eq: (_c: string, presentationId: string) => activeJobsQuery(presentationId) }) }))
  return { rpc, from, auth: { getUser: vi.fn() } }
}

const liveDb = (): Db => ({
  session: { id: 'session-1', supplier_id: 'supplier-1', status: 'Live' },
  activePresentationId: 'pres-A',
  jobs: [],
})

const run = (client: unknown, userId = 'supplier-1') =>
  startGradingJobCore({ supabase: client as never, user: { id: userId } }, 'session-1')

beforeEach(() => {
  vi.mocked(getProfileById).mockReset().mockResolvedValue(VERIFIED as never)
  vi.mocked(getActivePresentation).mockReset().mockResolvedValue({ id: 'pres-A', listing_id: 'listing-1' })
  vi.mocked(publishGradingToRoom).mockReset().mockResolvedValue(undefined)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('startGradingJobCore (shared core)', () => {
  it('valid active presentation: creates the job, notifies viewers, returns both ids', async () => {
    const db = liveDb()
    const client = clientFor(db, 'supplier-1')

    const result = await run(client)

    expect(result).toEqual({ success: true, gradingJobId: 'job-1', presentationId: 'pres-A' })
    expect(client.rpc).toHaveBeenCalledWith('create_grading_job', { p_live_session_id: 'session-1' })
    expect(publishGradingToRoom).toHaveBeenCalledWith('session-1', { status: 'started', presentationId: 'pres-A' })
    expect(client.rpc.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(publishGradingToRoom).mock.invocationCallOrder[0])
    expect(db.jobs).toEqual([{ id: 'job-1', presentation_id: 'pres-A', status: 'Pending' }])
  })

  it('uses ctx.user for the profile check and ctx.supabase for the presentation lookup', async () => {
    const client = clientFor(liveDb(), 'supplier-7')

    await run(client, 'supplier-7')

    expect(getProfileById).toHaveBeenCalledWith(client, 'supplier-7')
    expect(getActivePresentation).toHaveBeenCalledWith(client, 'session-1')
  })

  it.each([
    ['no profile', null, 'No business profile found for this account.'],
    ['a reseller', { ...VERIFIED, role: 'reseller' }, 'Only suppliers can run grading.'],
    ['an unverified supplier', { ...VERIFIED, supplier_verification_status: 'Pending' }, 'Your supplier account must be verified before running grading.'],
  ])('%s: rejected before any lookup or RPC', async (_name, profile, error) => {
    vi.mocked(getProfileById).mockResolvedValue(profile as never)
    const client = clientFor(liveDb(), 'supplier-1')

    expect(await run(client)).toEqual({ success: false, error })
    expect(getActivePresentation).not.toHaveBeenCalled()
    expect(client.rpc).not.toHaveBeenCalled()
  })

  it('session (and presentation) belonging to another supplier: the RPC refuses; generic error, no job, no notification', async () => {
    const db = { ...liveDb(), session: { id: 'session-1', supplier_id: 'supplier-2', status: 'Live' } }
    const client = clientFor(db, 'supplier-1')

    expect(await run(client)).toEqual({ success: false, error: GENERIC })
    expect(db.jobs).toEqual([])
    expect(publishGradingToRoom).not.toHaveBeenCalled()
  })

  it('no active presentation: rejected before the RPC', async () => {
    vi.mocked(getActivePresentation).mockResolvedValue(null)
    const client = clientFor(liveDb(), 'supplier-1')

    expect(await run(client)).toEqual({ success: false, error: 'No listing is currently being presented.' })
    expect(client.rpc).not.toHaveBeenCalled()
  })

  it('presentation ended between the lookup and the RPC: the RPC refuses; generic error', async () => {
    const db = { ...liveDb(), activePresentationId: null }

    expect(await run(clientFor(db, 'supplier-1'))).toEqual({ success: false, error: GENERIC })
    expect(publishGradingToRoom).not.toHaveBeenCalled()
  })

  it.each([
    ['session no longer Live', { status: 'Ended' }],
    ['60-minute cap reached', { overCap: true }],
  ])('%s: the RPC refuses; generic error', async (_name, change) => {
    const db = liveDb()
    Object.assign(db.session, change)

    expect(await run(clientFor(db, 'supplier-1'))).toEqual({ success: false, error: GENERIC })
  })

  it('an active job already exists: rejected by the early check, RPC not called', async () => {
    const db = liveDb()
    db.jobs.push({ id: 'job-0', presentation_id: 'pres-A', status: 'Processing' })
    const client = clientFor(db, 'supplier-1')

    expect(await run(client)).toEqual({ success: false, error: IN_PROGRESS })
    expect(client.rpc).not.toHaveBeenCalled()
  })

  it('a finished job on the same presentation does not block a new one', async () => {
    const db = liveDb()
    db.jobs.push({ id: 'job-0', presentation_id: 'pres-A', status: 'Cancelled' })

    expect(await run(clientFor(db, 'supplier-1'))).toMatchObject({ success: true })
  })

  it('concurrent attempts: both pass the early check, exactly one job is created, the other is told it is in progress', async () => {
    const db = liveDb()
    const client = clientFor(db, 'supplier-1')

    const results = await Promise.all([run(client), run(client)])

    // Both reached the RPC: it, not the early check, is the guard.
    expect(client.rpc).toHaveBeenCalledTimes(2)
    expect(results.filter((r) => r.success)).toHaveLength(1)
    expect(results.filter((r) => !r.success)).toEqual([{ success: false, error: IN_PROGRESS }])
    expect(db.jobs).toHaveLength(1)
    expect(publishGradingToRoom).toHaveBeenCalledTimes(1)
  })

  it('database RPC failure: generic error, no notification', async () => {
    const client = clientFor(liveDb(), 'supplier-1')
    client.rpc.mockResolvedValue({ data: null, error: { message: 'connection reset' } })

    expect(await run(client)).toEqual({ success: false, error: GENERIC })
    expect(publishGradingToRoom).not.toHaveBeenCalled()
  })

  it('RPC returns no job id: rejected, no notification', async () => {
    const client = clientFor(liveDb(), 'supplier-1')
    client.rpc.mockResolvedValue({ data: [], error: null })

    expect(await run(client)).toEqual({ success: false, error: 'Grading could not be started.' })
    expect(publishGradingToRoom).not.toHaveBeenCalled()
  })

  it('notification failure: the job still exists, so still success (logged)', async () => {
    vi.mocked(publishGradingToRoom).mockRejectedValue(new Error('realtime down'))

    expect(await run(clientFor(liveDb(), 'supplier-1'))).toEqual({ success: true, gradingJobId: 'job-1', presentationId: 'pres-A' })
    expect(console.error).toHaveBeenCalledWith('Live room: could not publish grading started for session session-1:', expect.any(Error))
  })
})
