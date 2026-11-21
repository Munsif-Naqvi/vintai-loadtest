import type { SupabaseClient } from '@supabase/supabase-js'
import { containsPattern, quoteFilterValue } from '@/lib/supabase/like-pattern'
import type { ResellerOrderFilters } from '../validation/reseller-order-filters'
import type { Order } from '../types'

// A failed query is never reported as "no orders".
export type ResellerOrdersResult = { ok: true; orders: Order[] } | { ok: false }

// My Orders: newest first, every status (so a failed payment can be found).
// Explicit buyer_id filter as well as RLS, since orders_select_supplier
// also lets suppliers read orders. Search matches the order number ("1042"
// works) or the stored title snapshot; supplier names aren't searchable
// (not stored, and joining the listing would drop non-public ones). The
// dashboard's getResellerOrders still hides Pending and Payment Failed.
export async function searchResellerOrders(
  supabase: SupabaseClient,
  buyerId: string,
  filters: ResellerOrderFilters
): Promise<ResellerOrdersResult> {
  let query = supabase.from('orders').select('*').eq('buyer_id', buyerId)

  if (filters.status) query = query.eq('status', filters.status)
  if (filters.query) {
    const pattern = quoteFilterValue(containsPattern(filters.query))
    query = query.or(`order_number.ilike.${pattern},listing_title.ilike.${pattern}`)
  }

  const { data, error } = await query.order('created_at', { ascending: false })

  if (error || !data) {
    return { ok: false }
  }

  return { ok: true, orders: data as Order[] }
}
