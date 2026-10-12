import type { SupabaseClient } from '@supabase/supabase-js'
import type { Order } from '../types'

// orders_select_buyer RLS scopes this; missing and not-owned both
// return null, indistinguishably.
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