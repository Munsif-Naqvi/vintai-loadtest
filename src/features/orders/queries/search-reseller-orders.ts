import type { SupabaseClient } from '@supabase/supabase-js'
import { containsPattern, quoteFilterValue } from '@/lib/supabase/like-pattern'
import type { ResellerOrderFilters } from '../validation/reseller-order-filters'
import type { Order } from '../types'

// A failed query is never reported as "no orders".
export type ResellerOrdersResult = { ok: true; orders: Order[] } | { ok: false }

// The reseller's own orders for My Orders, newest first, in every status
// (including Pending and Payment Failed, so a failed payment can be found),
// with optional status and search filters.
//
// Isolation: .eq('buyer_id', buyerId) plus RLS orders_select_buyer. The
// explicit buyer filter matters because orders_select_supplier also lets
// a supplier read orders on their listings.
//
// Search matches the order number (e.g. "VNT-1042" or just "1042") or the
// listing title snapshot stored on the order, case-insensitively. Both
// live on the order row, so no join is needed. The supplier's name is not
// searchable: orders don't store it, and reaching it through the listing
// would drop orders whose listing is no longer public.
//
// getResellerOrders (dashboard) is separate and still hides Pending and
// Payment Failed orders.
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
