'use server'

import { createClient } from '@/lib/supabase/server'
import type { OrderStatus } from '../types'

// Polled by checkout while an order is Pending. Reads orders.status,
// which the webhook writes; orders_select_buyer RLS limits it to the
// buyer's own order.
export async function getOrderStatus(orderId: string): Promise<{ status: OrderStatus } | null> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('orders')
    .select('status')
    .eq('id', orderId)
    .single()

  if (error) {
    return null
  }

  return data as { status: OrderStatus }
}