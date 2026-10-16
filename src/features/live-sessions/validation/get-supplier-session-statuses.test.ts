import { describe, it, expect } from 'vitest'
import { fetchSupplierSessionStatuses } from '../queries/get-supplier-session-statuses'
import {
  BROADCAST_HEARTBEAT_INTERVAL_MS,
  BROADCAST_MAX_DURATION_MS,
  BROADCAST_RECOVERY_WINDOW_MS,
  BROADCAST_STARTUP_WINDOW_MS,
} from '../broadcast-lifecycle'

const NOW = Date.parse('2026-10-16T12:00:00.000Z')
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString()

// A fake Supabase client: each from('live_sessions') chain records its
// calls and resolves to the next queued result (live first, then upcoming,
// the order the function builds them in).
function fakeClient(results: { data: unknown; error: unknown }[]) {
  const chains: { method: string; args: unknown[] }[][] = []
  const client = {
    from: (table: string) => {
      const calls: { method: string; args: unknown[] }[] = [{ method: 'from', args: [table] }]
      chains.push(calls)
      const result = results[chains.length - 1]
      const chain: Record<string, unknown> = {}
      for (const method of ['select', 'eq', 'gt', 'order']) {
        chain[method] = (...args: unknown[]) => {
          calls.push({ method, args })
          return chain
        }
      }
      chain.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject)
      return chain
    },
  }
  return { client: client as never, chains }
}

const ok = (data: unknown[]) => ({ data, error: null })

// Live rows in the database's order (started_at desc, then id).
function liveRow(id: string, supplierId: string, timing: Partial<Record<string, string | null>>) {
  return {
    id, title: `Session ${id}`, supplier_id: supplierId, status: 'Live',
    started_at: iso(-10 * 60_000), broadcast_started_at: null, broadcast_last_seen_at: null, startup_extended_at: null,
    ...timing,
  }
}
// Broadcasting with a fresh heartbeat.
const broadcasting = { broadcast_started_at: iso(-5 * 60_000), broadcast_last_seen_at: iso(-2_000) }

describe('fetchSupplierSessionStatuses', () => {
  it('reads Live sessions and only future Scheduled sessions, with supplier_id, in a deterministic order', async () => {
    const { client, chains } = fakeClient([ok([]), ok([])])
    await fetchSupplierSessionStatuses(client, { nowMs: NOW })
    const [live, upcoming] = chains
    expect(live).toContainEqual({ method: 'eq', args: ['status', 'Live'] })
    expect((live.find((call) => call.method === 'select')!.args[0] as string)).toContain('supplier_id')
    expect(live.filter((call) => call.method === 'order').map((call) => call.args)).toEqual([
      ['started_at', { ascending: false }],
      ['id', { ascending: true }],
    ])
    expect(upcoming).toContainEqual({ method: 'eq', args: ['status', 'Scheduled'] })
    expect(upcoming).toContainEqual({ method: 'gt', args: ['scheduled_start_at', iso(0)] })
    expect(upcoming.filter((call) => call.method === 'order').map((call) => call.args)).toEqual([
      ['scheduled_start_at', { ascending: true }],
      ['id', { ascending: true }],
    ])
    // Only public columns of live_sessions, never stream ids.
    for (const chain of chains) {
      expect(chain.find((call) => call.method === 'select')!.args[0]).not.toContain('cloudflare_stream_id')
    }
  })

  it('scopes both reads to one supplier when asked (the profile page)', async () => {
    const { client, chains } = fakeClient([ok([]), ok([])])
    await fetchSupplierSessionStatuses(client, { supplierId: 'sup-1', nowMs: NOW })
    for (const chain of chains) expect(chain).toContainEqual({ method: 'eq', args: ['supplier_id', 'sup-1'] })
  })

  it('live status follows deriveBuyerAvailability: live, starting soon, reconnecting; past a deadline is not live', async () => {
    const { client } = fakeClient([
      ok([
        liveRow('a', 'live-sup', broadcasting),
        // Activated 1 minute ago, no broadcast yet: inside the startup window.
        liveRow('b', 'starting-sup', { started_at: iso(-60_000) }),
        // Last heartbeat 30 s ago: stale but inside the recovery window.
        liveRow('c', 'reconnecting-sup', { broadcast_started_at: iso(-5 * 60_000), broadcast_last_seen_at: iso(-30_000) }),
        // Still 'Live' in the database, but the startup window has passed.
        liveRow('d', 'startup-expired-sup', { started_at: iso(-BROADCAST_STARTUP_WINDOW_MS - 60_000) }),
        // Past the recovery window.
        liveRow('e', 'lost-sup', {
          broadcast_started_at: iso(-10 * 60_000),
          broadcast_last_seen_at: iso(-(BROADCAST_HEARTBEAT_INTERVAL_MS + BROADCAST_RECOVERY_WINDOW_MS + 1_000)),
        }),
        // Past the 60-minute cap.
        liveRow('f', 'capped-sup', {
          started_at: iso(-BROADCAST_MAX_DURATION_MS - 120_000),
          broadcast_started_at: iso(-BROADCAST_MAX_DURATION_MS - 60_000),
          broadcast_last_seen_at: iso(-1_000),
        }),
      ]),
      ok([]),
    ])
    const result = await fetchSupplierSessionStatuses(client, { nowMs: NOW })
    if (!result.ok) throw new Error('expected ok')
    expect(result.bySupplierId.get('live-sup')?.live?.availability).toBe('live')
    expect(result.bySupplierId.get('starting-sup')?.live?.availability).toBe('starting_soon')
    expect(result.bySupplierId.get('reconnecting-sup')?.live?.availability).toBe('reconnecting')
    for (const supplier of ['startup-expired-sup', 'lost-sup', 'capped-sup']) {
      expect(result.bySupplierId.get(supplier)?.live ?? null).toBeNull()
    }
  })

  it('several Live sessions: the first available one in started_at-desc order wins (one entry per supplier)', async () => {
    const { client } = fakeClient([
      ok([
        // Newest, but past its startup window: skipped.
        liveRow('newest-dead', 'sup', { started_at: iso(-BROADCAST_STARTUP_WINDOW_MS - 1_000) }),
        liveRow('middle', 'sup', broadcasting),
        liveRow('oldest', 'sup', broadcasting),
      ]),
      ok([]),
    ])
    const result = await fetchSupplierSessionStatuses(client, { nowMs: NOW })
    if (!result.ok) throw new Error('expected ok')
    expect(result.bySupplierId.size).toBe(1)
    expect(result.bySupplierId.get('sup')?.live?.id).toBe('middle')
  })

  it('upcoming: the soonest future Scheduled session; live and upcoming are both kept (callers show live first)', async () => {
    const { client } = fakeClient([
      ok([liveRow('l1', 'both-sup', broadcasting)]),
      ok([
        { id: 'u1', title: 'Soon', supplier_id: 'both-sup', scheduled_start_at: iso(60 * 60_000) },
        { id: 'u2', title: 'Later', supplier_id: 'both-sup', scheduled_start_at: iso(2 * 60 * 60_000) },
        { id: 'u3', title: 'Only upcoming', supplier_id: 'upcoming-sup', scheduled_start_at: iso(30 * 60_000) },
      ]),
    ])
    const result = await fetchSupplierSessionStatuses(client, { nowMs: NOW })
    if (!result.ok) throw new Error('expected ok')
    expect(result.bySupplierId.get('both-sup')).toEqual({
      live: { id: 'l1', title: 'Session l1', availability: 'live' },
      upcoming: { id: 'u1', title: 'Soon', scheduled_start_at: iso(60 * 60_000) },
    })
    expect(result.bySupplierId.get('upcoming-sup')).toEqual({
      live: null,
      upcoming: { id: 'u3', title: 'Only upcoming', scheduled_start_at: iso(30 * 60_000) },
    })
  })

  it('either read failing is a failure, never "no sessions"', async () => {
    const error = { message: 'boom' }
    expect(await fetchSupplierSessionStatuses(fakeClient([{ data: null, error }, ok([])]).client, { nowMs: NOW })).toEqual({ ok: false })
    expect(await fetchSupplierSessionStatuses(fakeClient([ok([]), { data: null, error }]).client, { nowMs: NOW })).toEqual({ ok: false })
  })
})
