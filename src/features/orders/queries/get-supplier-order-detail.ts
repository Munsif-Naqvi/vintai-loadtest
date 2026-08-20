import type { SupabaseClient } from '@supabase/supabase-js'
import type { SupplierOrderView } from '../types'

// Same authorization mechanism as getSupplierOrders: relies entirely on
// the existing orders_select_supplier RLS policy (orders.listing_id ->
// listings.supplier_id = auth.uid()). A supplier requesting an order
// that isn't theirs (via URL tampering or otherwise) simply gets no row
// back — RLS makes this impossible to bypass by changing the id in the
// URL, since the policy is enforced at the database level regardless of
// what id this function is asked for.
//
// Same buyer display_name join as the list query, for the same reason
// (public, no new RLS needed).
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