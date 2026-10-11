import type { SupabaseClient } from '@supabase/supabase-js'
import type { SupplierOrderView } from '../types'

type SupplierOrderRow = Omit<SupplierOrderView, 'buyer_display_name'> & {
  buyer: { display_name: string | null } | null
}

// Relies on orders_select_supplier RLS. Joins the buyer's public
// display_name so a supplier can tell orders apart.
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