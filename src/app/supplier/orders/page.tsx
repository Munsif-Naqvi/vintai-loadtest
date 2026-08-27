import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getSupplierOrders } from '@/features/orders/queries/get-supplier-orders'
import { SupplierOrdersList } from '@/features/orders/components/supplier-orders-list'

// Authentication/authorization for this route are already enforced by the
// Proxy + authorizeRoute() before this page renders, same as every other
// /supplier/* page.
//
// Restyled for Stage 7 (supplier orders UI migration), using the
// approved wireframe's orders-empty/orders-list screens as visual
// reference. Rendered inside AppShell, which already provides the
// page's outer <main>/max-width/padding — this page returns a plain
// fragment rather than a second nested <main>, matching the convention
// Stage 3/5/6 established. getSupplierOrders is completely unchanged
// (still relies entirely on orders_select_supplier RLS, still returns
// every status, still no service-role client) — only presentation
// moved into SupplierOrdersList.
export default async function SupplierOrdersPage() {
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const orders = await getSupplierOrders(supabase)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold">Orders</h1>
        <p className="text-muted-foreground text-sm">
          Every order across your listings, newest first.
        </p>
      </div>

      <SupplierOrdersList orders={orders} />
    </div>
  )
}
