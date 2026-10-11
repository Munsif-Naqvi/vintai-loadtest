import type { SupabaseClient } from '@supabase/supabase-js'
import type { Order } from '../types'

// orders_select_buyer RLS is the only scoping.
export async function getResellerOrders(supabase: SupabaseClient): Promise<Order[]> {
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .in('status', ['Paid', 'Shipped', 'Completed']) // only show orders that are actually in progress or completed
    .order('created_at', { ascending: false })

  if (error) {
    return []
  }

  return data as Order[]
}