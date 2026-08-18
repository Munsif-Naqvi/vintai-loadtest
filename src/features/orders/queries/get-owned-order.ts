import type { SupabaseClient } from '@supabase/supabase-js'
import type { Order } from '../types'

// Relies entirely on the existing orders_select_buyer RLS policy
// (buyer_id = auth.uid()) for scoping — this is a plain authenticated
// read, not a service-role query. A nonexistent order id, or one
// belonging to a different buyer, simply matches no row under RLS and
// returns null; the caller cannot distinguish the two, by design (same
// convention as getPublishedListingById).
export async function getOwnedOrder(
  supabase: SupabaseClient,
  orderId: string
): Promise<Order | null> {
  const { data, error } = await supabase.from('orders').select('*').eq('id', orderId).single()

  if (error) {
    return null
  }

  return data as Order
}