import type { SupabaseClient } from '@supabase/supabase-js'
import type { MonthRange } from '../hooks/month-range'

// Thin wrapper over get_supplier_monthly_gmv() — all real logic
// (qualifying statuses, ownership scoping via RLS, the SUM itself)
// lives in that SQL function; this only handles the round trip and one
// real defensive concern: Postgres `numeric` columns are frequently
// returned as STRINGS by PostgREST (to avoid floating-point precision
// loss for arbitrary-precision decimals), not JS numbers — Number(data)
// handles both cases rather than assuming one.
export async function getSupplierMonthlyGmv(
  supabase: SupabaseClient,
  monthRange: MonthRange
): Promise<number> {
  const { data, error } = await supabase.rpc('get_supplier_monthly_gmv', {
    p_month_start: monthRange.start.toISOString(),
    p_month_end: monthRange.end.toISOString(),
  })

  if (error) {
    console.error('getSupplierMonthlyGmv failed:', error)
    return 0
  }

  const value = Number(data)
  return Number.isFinite(value) ? value : 0
}