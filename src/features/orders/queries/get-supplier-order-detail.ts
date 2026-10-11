import type { SupabaseClient } from '@supabase/supabase-js'
import type { SupplierOrderView } from '../types'

// orders_select_supplier RLS means another supplier's order simply
// returns no row. Includes the buyer's public display_name.
export async function getSupplierOrderDetail(
  supabase: SupabaseClient,
  orderId: string
): Promise<SupplierOrderView | null> {
  const { data, error } = await supabase
    .from('orders')
    .select('*, buyer:users(display_name)')
    .eq('id', orderId)
    .single()

  if (error || !data) {
    return null
  }

  const { buyer, ...order } = data as Record<string, unknown> & {
    buyer: { display_name: string | null } | null
  }

  return {
    ...(order as unknown as SupplierOrderView),
    buyer_display_name: buyer?.display_name ?? null,
  }
}