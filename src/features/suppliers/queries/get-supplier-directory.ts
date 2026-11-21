import type { SupabaseClient } from '@supabase/supabase-js'
import {
  fetchSupplierSessionStatuses,
  type SupplierSessionStatus,
} from '@/features/live-sessions/queries/get-supplier-session-statuses'
import { searchSuppliers } from './search-suppliers'
import type { SupplierDirectoryState } from '../validation/supplier-directory'
import type { SupplierSearchHit } from '../types'

export interface SupplierDirectoryEntry extends SupplierSessionStatus {
  supplier: SupplierSearchHit
}

// A failure is `error`, never an empty directory. sessionsAvailable: false
// when suppliers loaded but statuses didn't (shown without status).
export type SupplierDirectoryView =
  | { kind: 'error' }
  | { kind: 'ok'; entries: SupplierDirectoryEntry[]; sessionsAvailable: boolean }

const NO_SESSIONS: SupplierSessionStatus = { live: null, upcoming: null }

// 0 live, 1 upcoming, 2 neither.
function statusRank(entry: SupplierDirectoryEntry): number {
  return entry.live ? 0 : entry.upcoming ? 1 : 2
}

// Order: with a query, match tier then live, upcoming (soonest), name;
// without, live, upcoming, name. "Name" is the DB's stable order, and
// Array.sort is stable, so ties keep it.
export function sortDirectoryEntries(entries: SupplierDirectoryEntry[], hasQuery: boolean): SupplierDirectoryEntry[] {
  return [...entries].sort((a, b) => {
    if (hasQuery) {
      const tier = (b.supplier.match_tier ?? -1) - (a.supplier.match_tier ?? -1)
      if (tier !== 0) return tier
    }
    const rank = statusRank(a) - statusRank(b)
    if (rank !== 0) return rank
    if (!a.live && !b.live && a.upcoming && b.upcoming) {
      return new Date(a.upcoming.scheduled_start_at).getTime() - new Date(b.upcoming.scheduled_start_at).getTime()
    }
    return 0
  })
}

export async function getSupplierDirectory(
  supabase: SupabaseClient,
  state: SupplierDirectoryState,
  nowMs: number = Date.now()
): Promise<SupplierDirectoryView> {
  const [suppliers, sessions] = await Promise.all([
    searchSuppliers(supabase, state.query),
    fetchSupplierSessionStatuses(supabase, { nowMs }),
  ])

  if (!suppliers.ok) {
    return { kind: 'error' }
  }
  // Without session data "Live now" can't be answered; an empty list would
  // wrongly claim nobody is live.
  if (!sessions.ok && state.liveOnly) {
    return { kind: 'error' }
  }

  const entries = suppliers.suppliers.map((supplier) => ({
    supplier,
    ...((sessions.ok && sessions.bySupplierId.get(supplier.id)) || NO_SESSIONS),
  }))

  return {
    kind: 'ok',
    entries: sortDirectoryEntries(
      state.liveOnly ? entries.filter((entry) => entry.live !== null) : entries,
      state.query !== null
    ),
    sessionsAvailable: sessions.ok,
  }
}
