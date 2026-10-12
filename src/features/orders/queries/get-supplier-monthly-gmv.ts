import type { SupabaseClient } from '@supabase/supabase-js'
import type { MonthRange } from '../hooks/month-range'

// Logic lives in get_supplier_monthly_gmv(). PostgREST often returns
// `numeric` as a string, so Number() handles both.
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