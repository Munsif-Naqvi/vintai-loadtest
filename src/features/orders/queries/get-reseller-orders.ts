import type { SupabaseClient } from '@supabase/supabase-js'
import type { Order } from '../types'

// Plain authenticated read — relies entirely on the existing
// orders_select_buyer RLS policy (orders.buyer_id = auth.uid()), same
// mechanism getOwnedOrder already uses for a single order. No
// service-role client, no manual filtering by this function or its
// caller — RLS is the only thing scoping this to the calling reseller's
// own orders.
export async function getResellerOrders(supabase: SupabaseClient): Promise<Order[]> {
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .in('status', ['Paid', 'Shipped', 'Completed', 'Payment Failed']) // only show orders that are actually in progress or completed
    .order('created_at', { ascending: false })

  if (error) {
    return []
  }

  return data as Order[]
}