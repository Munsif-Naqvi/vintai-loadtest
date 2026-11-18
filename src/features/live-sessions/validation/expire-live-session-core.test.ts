import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/cloudflare/stream', () => ({ deleteLiveInput: vi.fn() }))
vi.mock('../realtime/broadcast-session-ended', () => ({ broadcastSessionEnded: vi.fn() }))

import { deleteLiveInput } from '../../../lib/cloudflare/stream'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'
import { expireLiveSessionCore } from '../server/expire-live-session-core'

const NOW = Date.parse('2026-10-12T12:00:00Z')
const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString()
const secondsAgo = (s: number) => new Date(NOW - s * 1000).toISOString()

interface Row {
  status: string
  started_at: string | null
  broadcast_started_at: string | null
  broadcast_last_seen_at: string | null
  startup_extended_at: string | null
}

// Stands in for expire_overdue_live_sessions(): the WHERE clause of the
// real RPC (20261012222353_broadcast_startup_extension.sql), evaluated
// against the "database clock" NOW. It returns the expired id, or nothing.
function rpcLike(row: Row) {
  const ms = (v: string | null) => (v ? Date.parse(v) : null)
  const started = ms(row.started_at)
  const broadcast = ms(row.broadcast_started_at)
  const lastSeen = ms(row.broadcast_last_seen_at)
  const startupDeadline = started === null ? null : started + 180_000 + (row.startup_extended_at ? 120_000 : 0)
  const overdue =
    row.status === 'Live' &&
    started !== null &&
    ((broadcast === null && startupDeadline! <= NOW) ||
      (broadcast !== null && broadcast + 3_600_000 <= NOW) ||
      (broadcast !== null && lastSeen! + 105_000 <= NOW))
  return vi.fn().mockResolvedValue({ data: overdue ? [{ live_session_id: 'session-1' }] : [], error: null })
}

function makeSupabase(rpc: ReturnType<typeof vi.fn>, cloudflareStreamId: string | null = 'cf-123') {
  const eq = vi.fn()
  const chain = {
    eq: eq.mockImplementation(() => chain),
    single: () => Promise.resolve({ data: { cloudflare_stream_id: cloudflareStreamId } }),
  }
  const select = vi.fn(() => chain)
  return { rpc, from: vi.fn(() => ({ select })), auth: { getUser: vi.fn() }, eq }
}

const LIVE_BROADCASTING: Row = {
  status: 'Live',
  started_at: minutesAgo(30),
  broadcast_started_at: minutesAgo(29),
  broadcast_last_seen_at: secondsAgo(4),
  startup_extended_at: null,
}

const run = (supabase: ReturnType<typeof makeSupabase>) => expireLiveSessionCore({ supabase: supabase as never }, 'session-1')

beforeEach(() => {
  vi.mocked(deleteLiveInput).mockReset().mockResolvedValue(undefined)
  vi.mocked(broadcastSessionEnded).mockReset().mockResolvedValue(undefined)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('expireLiveSessionCore (shared core)', () => {
  it.each([
    ['60-minute cap reached', { ...LIVE_BROADCASTING, broadcast_started_at: minutesAgo(61) }],
    ['heartbeat gap over 105 s', { ...LIVE_BROADCASTING, broadcast_last_seen_at: secondsAgo(106) }],
    ['startup window (3 min) passed without broadcasting', { ...LIVE_BROADCASTING, started_at: minutesAgo(4), broadcast_started_at: null, broadcast_last_seen_at: null }],
  ])('overdue (%s): expired, then viewers notified, then Cloudflare cleaned up', async (_name, row) => {
    const supabase = makeSupabase(rpcLike(row))

    const result = await run(supabase)

    expect(result).toEqual({ expired: true })
    expect(supabase.rpc).toHaveBeenCalledWith('expire_overdue_live_sessions', { p_live_session_id: 'session-1' })
    expect(broadcastSessionEnded).toHaveBeenCalledWith('session-1')
    expect(deleteLiveInput).toHaveBeenCalledWith('cf-123')
    const order = [
      supabase.rpc.mock.invocationCallOrder[0],
      vi.mocked(broadcastSessionEnded).mock.invocationCallOrder[0],
      vi.mocked(deleteLiveInput).mock.invocationCallOrder[0],
    ]
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it.each([
    ['broadcasting, within every deadline', LIVE_BROADCASTING],
    ['heartbeat gap of 100 s: inside the 105 s window (15 s heartbeat + 90 s recovery)', { ...LIVE_BROADCASTING, broadcast_last_seen_at: secondsAgo(100) }],
    ['startup window still open', { ...LIVE_BROADCASTING, started_at: minutesAgo(2), broadcast_started_at: null, broadcast_last_seen_at: null }],
    ['startup extension keeps it open (4 min of 5)', { ...LIVE_BROADCASTING, started_at: minutesAgo(4), broadcast_started_at: null, broadcast_last_seen_at: null, startup_extended_at: minutesAgo(2) }],
  ])('not yet eligible (%s): not expired, no notification, no cleanup', async (_name, row) => {
    const supabase = makeSupabase(rpcLike(row))

    expect(await run(supabase)).toEqual({ expired: false })
    expect(broadcastSessionEnded).not.toHaveBeenCalled()
    expect(supabase.from).not.toHaveBeenCalled()
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })

  it.each([
    ['already Ended', { ...LIVE_BROADCASTING, status: 'Ended', broadcast_started_at: minutesAgo(90) }],
    ['already Expired (e.g. by the cron sweep)', { ...LIVE_BROADCASTING, status: 'Expired', broadcast_started_at: minutesAgo(90) }],
    ['still Scheduled', { ...LIVE_BROADCASTING, status: 'Scheduled', started_at: null, broadcast_started_at: null, broadcast_last_seen_at: null }],
  ])('ineligible (%s): not expired, no side effects', async (_name, row) => {
    const supabase = makeSupabase(rpcLike(row))

    expect(await run(supabase)).toEqual({ expired: false })
    expect(broadcastSessionEnded).not.toHaveBeenCalled()
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })

  it.each([
    ['null data', null],
    ['non-array data', { live_session_id: 'session-1' }],
  ])('RPC returns %s: not expired', async (_name, data) => {
    const supabase = makeSupabase(vi.fn().mockResolvedValue({ data, error: null }))

    expect(await run(supabase)).toEqual({ expired: false })
    expect(broadcastSessionEnded).not.toHaveBeenCalled()
  })

  it('RPC failure: not expired, logged, never throws, no side effects', async () => {
    const supabase = makeSupabase(vi.fn().mockResolvedValue({ data: null, error: { message: 'timeout' } }))

    expect(await run(supabase)).toEqual({ expired: false })
    expect(console.error).toHaveBeenCalledWith('expireLiveSessionIfDue: RPC failed:', { message: 'timeout' })
    expect(broadcastSessionEnded).not.toHaveBeenCalled()
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })

  it('viewer notification failure: still expired, logged, and Cloudflare cleanup still runs', async () => {
    vi.mocked(broadcastSessionEnded).mockRejectedValue(new Error('realtime unreachable'))
    const supabase = makeSupabase(rpcLike({ ...LIVE_BROADCASTING, broadcast_started_at: minutesAgo(61) }))

    expect(await run(supabase)).toEqual({ expired: true })
    expect(deleteLiveInput).toHaveBeenCalledWith('cf-123')
    expect(console.error).toHaveBeenCalledWith(
      'Failed to broadcast session-ended for expired session session-1:',
      expect.any(Error)
    )
  })

  it('Cloudflare cleanup failure after the transition: still expired, logged, nothing undone', async () => {
    vi.mocked(deleteLiveInput).mockRejectedValue(new Error('cloudflare unreachable'))
    const supabase = makeSupabase(rpcLike({ ...LIVE_BROADCASTING, broadcast_started_at: minutesAgo(61) }))

    expect(await run(supabase)).toEqual({ expired: true })
    expect(supabase.rpc).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith(
      'Failed to delete Cloudflare live input cf-123 while auto-expiring session session-1.'
    )
  })

  it('no cloudflare_stream_id: expires without a cleanup attempt', async () => {
    const supabase = makeSupabase(rpcLike({ ...LIVE_BROADCASTING, broadcast_started_at: minutesAgo(61) }), null)

    expect(await run(supabase)).toEqual({ expired: true })
    expect(deleteLiveInput).not.toHaveBeenCalled()
  })

  it('authorization as today: no profile, role or ownership check; the RPC decides', async () => {
    const supabase = makeSupabase(rpcLike({ ...LIVE_BROADCASTING, broadcast_started_at: minutesAgo(61) }))

    await run(supabase)

    expect(supabase.auth.getUser).not.toHaveBeenCalled()
    expect(supabase.from).toHaveBeenCalledTimes(1)
    expect(supabase.from).toHaveBeenCalledWith('live_sessions')
    expect(supabase.eq).toHaveBeenCalledTimes(1)
    expect(supabase.eq).toHaveBeenCalledWith('id', 'session-1')
    expect(supabase.rpc.mock.invocationCallOrder[0]).toBeLessThan(supabase.from.mock.invocationCallOrder[0])
  })
})
