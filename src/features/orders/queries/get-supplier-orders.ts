import type { SupabaseClient } from '@supabase/supabase-js'
import type { SupplierOrderView } from '../types'

type SupplierOrderRow = Omit<SupplierOrderView, 'buyer_display_name'> & {
  buyer: { display_name: string | null } | null
}

// Plain authenticated read — relies entirely on the existing
// orders_select_supplier RLS policy (orders.listing_id -> listings.
// supplier_id = auth.uid()), same as getOwnedOrder does for buyers via
// orders_select_buyer. No service-role client needed for a read that RLS
// already permits correctly.
//
// Joins the buyer's display_name via the existing orders.buyer_id ->
// public.users.id foreign key — display_name is genuinely public
// (users_select_public: using (true)), so this join needs no new RLS
// policy and no schema change. Added specifically so a supplier can tell
// two orders for the same listing apart (see SupplierOrderView).
export async function getSupplierOrders(supabase: SupabaseClient): Promise<SupplierOrderView[]> {
  const { data, error } = await supabase
    .from('orders')
    .select('*, buyer:users(display_name)')
    .in('status', ['Paid', 'Shipped', 'Completed']) // only show orders that are actually in progress or completed
    .order('created_at', { ascending: false })

  if (error) {
    return []
  }

  return (data as unknown as SupplierOrderRow[]).map(({ buyer, ...order }): SupplierOrderView => ({
    ...order,
    buyer_display_name: buyer?.display_name ?? null,
  }))
}