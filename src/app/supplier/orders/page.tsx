import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { formatPrice } from '@/lib/currency'
import { getSupplierOrders } from '@/features/orders/queries/get-supplier-orders'
import { ShipOrderButton } from '@/features/orders/components/ship-order-button'

// Authentication/authorization for this route are already enforced by the
// Proxy + authorizeRoute() before this page renders, same as every other
// /supplier/* page. Functional MVP only, per F2's explicit scope — no
// visual polish, no filtering/sorting, no pagination.
export default async function SupplierOrdersPage() {
  const profile = await getCurrentUserProfile()
 
  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">Unable to load your profile.</p>
      </main>
    )
  }
 
  const supabase = await createClient()
  // getSupplierOrders relies entirely on the existing orders_select_supplier
  // RLS policy (orders.listing_id -> listings.supplier_id = auth.uid()) —
  // no service-role client, no manual filtering by this page.
  const orders = await getSupplierOrders(supabase)
 
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Link href="/supplier" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← Supplier Home
        </Link>
        <h1 className="text-2xl font-semibold">Orders</h1>
      </div>
 
      {orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">No orders yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {orders.map((order) => (
            <li
              key={order.id}
              className="flex items-center justify-between gap-4 rounded-md border border-input p-4"
            >
              <Link href={`/supplier/orders/${order.id}`} className="flex flex-col gap-0.5 hover:underline">
                <div className="flex items-center gap-2">
                  <p className="font-medium">{order.listing_title}</p>
                  <span className="text-xs text-muted-foreground">{order.order_number}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {order.buyer_display_name ?? 'Buyer'} · Qty {order.quantity} ·{' '}
                  {formatPrice(order.total_price)} · {order.status}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(order.created_at).toLocaleString()}
                </p>
              </Link>
 
              {order.status === 'Paid' ? (
                <ShipOrderButton
                  orderId={order.id}
                  orderNumber={order.order_number}
                  recipientName={order.recipient_name}
                />
              ) : order.status === 'Shipped' ? (
                <span className="text-xs text-emerald-600">Shipped</span>
              ) : (
                <span className="text-xs text-muted-foreground">{order.status}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
 
