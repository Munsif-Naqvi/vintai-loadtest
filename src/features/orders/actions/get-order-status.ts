'use server'

import { createClient } from '@/lib/supabase/server'
import type { OrderStatus } from '../types'

// The smallest mechanism that satisfies "the client needs a secure way
// to learn the final order state": a single-column, RLS-scoped read of
// the SAME orders.status the webhook already writes to. No new table, no
// new status field, no duplicate tracking of payment state anywhere —
// orders remains the only source of truth. Polled from the client every
// few seconds while an order is Pending; the buyer can only ever read
// their own order, enforced by the same orders_select_buyer RLS policy
// getOwnedOrder relies on, not by anything in this action's own logic.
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