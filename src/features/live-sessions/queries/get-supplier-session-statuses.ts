import type { SupabaseClient } from '@supabase/supabase-js'
import { deriveBuyerAvailability, type BroadcastTiming } from '../broadcast-lifecycle'
import type { PublicLiveSessionSummary, PublicUpcomingLiveSessionSummary } from './get-public-live-sessions'

// Per-supplier live/upcoming status for the supplier directory and
// profiles. The same public reads as get-public-live-sessions.ts (RLS:
// live_sessions_select_public), plus supplier_id; /live and the homepage
// keep using their own functions unchanged.
//
//   live      the supplier's most recently started Live session that
//             deriveBuyerAvailability() reports as starting_soon, live or
//             reconnecting (the /live ordering: started_at desc, then id).
//             A Live row past a broadcast deadline is never live here.
//   upcoming  the supplier's soonest Scheduled session whose
//             scheduled_start_at is still in the future (then id). A
//             session past its scheduled time is not "upcoming", even while
//             the 12-hour start window keeps it Scheduled.
//
// Both are kept even when a supplier has both; callers show live first.
export interface SupplierSessionStatus {
  live: PublicLiveSessionSummary | null
  upcoming: PublicUpcomingLiveSessionSummary | null
}

// A failed read is `ok: false`, never "no sessions".
export type SupplierSessionStatusesResult =
  | { ok: true; bySupplierId: Map<string, SupplierSessionStatus> }
  | { ok: false }

type LiveRow = BroadcastTiming & { id: string; title: string; supplier_id: string }
type UpcomingRow = PublicUpcomingLiveSessionSummary & { supplier_id: string }

export async function fetchSupplierSessionStatuses(
  supabase: SupabaseClient,
  { supplierId = null, nowMs = Date.now() }: { supplierId?: string | null; nowMs?: number } = {}
): Promise<SupplierSessionStatusesResult> {
  let liveQuery = supabase
    .from('live_sessions')
    .select('id, title, supplier_id, status, started_at, broadcast_started_at, broadcast_last_seen_at, startup_extended_at')
    .eq('status', 'Live')
  let upcomingQuery = supabase
    .from('live_sessions')
    .select('id, title, supplier_id, scheduled_start_at')
    .eq('status', 'Scheduled')
    .gt('scheduled_start_at', new Date(nowMs).toISOString())
  if (supplierId !== null) {
    liveQuery = liveQuery.eq('supplier_id', supplierId)
    upcomingQuery = upcomingQuery.eq('supplier_id', supplierId)
  }

  const [live, upcoming] = await Promise.all([
    liveQuery.order('started_at', { ascending: false }).order('id', { ascending: true }),
    upcomingQuery.order('scheduled_start_at', { ascending: true }).order('id', { ascending: true }),
  ])

  if (live.error || !live.data || upcoming.error || !upcoming.data) {
    return { ok: false }
  }

  const bySupplierId = new Map<string, SupplierSessionStatus>()
  const statusFor = (id: string) => {
    let status = bySupplierId.get(id)
    if (!status) {
      status = { live: null, upcoming: null }
      bySupplierId.set(id, status)
    }
    return status
  }

  for (const session of live.data as LiveRow[]) {
    const availability = deriveBuyerAvailability(session, nowMs)
    if (availability === 'unavailable') continue
    const status = statusFor(session.supplier_id)
    status.live ??= { id: session.id, title: session.title, availability }
  }

  for (const session of upcoming.data as UpcomingRow[]) {
    const status = statusFor(session.supplier_id)
    status.upcoming ??= { id: session.id, title: session.title, scheduled_start_at: session.scheduled_start_at }
  }

  return { ok: true, bySupplierId }
}
