import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { formatPrice } from '@/lib/currency'
import { getResellerOrders } from '@/features/orders/queries/get-reseller-orders'

// Authentication/authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders, same as every
// other /reseller/* page (mirrors /supplier/orders/page.tsx exactly).
// Functional MVP only, per F3's explicit scope — no filtering/sorting/
// pagination.
export default async function ResellerOrdersPage() {
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">Unable to load your profile.</p>
      </main>
    )
  }

  const supabase = await createClient()
  // getResellerOrders relies entirely on the existing orders_select_buyer
  // RLS policy (orders.buyer_id = auth.uid()) — no service-role client,
  // no manual filtering by this page.
  const orders = await getResellerOrders(supabase)

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Link href="/reseller" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← Reseller Home
        </Link>
        <h1 className="text-2xl font-semibold">My Orders</h1>
      </div>

      {orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">You haven&apos;t placed any orders yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {orders.map((order) => (
            <li key={order.id} className="rounded-md border border-input p-4">
              <Link href={`/reseller/orders/${order.id}`} className="flex flex-col gap-0.5 hover:underline">
                <div className="flex items-center gap-2">
                  <p className="font-medium">{order.listing_title}</p>
                  <span className="text-xs text-muted-foreground">{order.order_number}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Qty {order.quantity} · {formatPrice(order.total_price)} · {order.status}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(order.created_at).toLocaleString()}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}