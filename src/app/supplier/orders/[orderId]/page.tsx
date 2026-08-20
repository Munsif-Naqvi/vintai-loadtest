import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getSupplierOrderDetail } from '@/features/orders/queries/get-supplier-order-detail'
import { FulfillOrderButton } from '@/features/orders/components/fulfill-order-button'

interface SupplierOrderDetailPageProps {
  params: Promise<{ orderId: string }>
}

// Authentication/authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders, same as every
// other /supplier/* page. The REAL protection against a supplier
// accessing another supplier's order by changing the URL is
// getSupplierOrderDetail's RLS-backed query, not this page — a
// nonexistent/not-owned order simply returns null and this page 404s,
// exactly the same outcome whether the order doesn't exist or just isn't
// this supplier's.
export default async function SupplierOrderDetailPage({
  params,
}: SupplierOrderDetailPageProps) {
  const { orderId } = await params
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">Unable to load your profile.</p>
      </main>
    )
  }

  const supabase = await createClient()
  const order = await getSupplierOrderDetail(supabase, orderId)

  if (!order) {
    notFound()
  }

  const fullAddress = [order.address, order.city, order.state, order.postal_code, order.country]
    .filter(Boolean)
    .join(', ')

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Link href="/supplier/orders" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← Back to Orders
        </Link>
        <h1 className="text-2xl font-semibold">{order.order_number}</h1>
      </div>

      <section className="flex flex-col gap-1 rounded-md border border-input p-4">
        <h2 className="text-sm font-medium text-muted-foreground">Order</h2>
        <p>Order number: {order.order_number}</p>
        <p>Status: {order.status}</p>
        <p>Created: {new Date(order.created_at).toLocaleString()}</p>
      </section>

      <section className="flex flex-col gap-1 rounded-md border border-input p-4">
        <h2 className="text-sm font-medium text-muted-foreground">Buyer</h2>
        <p>{order.buyer_display_name ?? 'Buyer'}</p>
      </section>

      <section className="flex flex-col gap-1 rounded-md border border-input p-4">
        <h2 className="text-sm font-medium text-muted-foreground">Shipping</h2>
        {order.recipient_name ? (
          <>
            <p>{order.recipient_name}</p>
            <p>{order.phone}</p>
            <p>{fullAddress}</p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            No shipping information on file for this order.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-1 rounded-md border border-input p-4">
        <h2 className="text-sm font-medium text-muted-foreground">Purchase</h2>
        <p>{order.listing_title}</p>
        <p>Quantity: {order.quantity}</p>
        <p>Unit price: ${order.unit_price.toFixed(2)}</p>
        <p className="font-medium">Total: ${order.total_price.toFixed(2)}</p>
      </section>

      <section className="flex flex-col gap-2 rounded-md border border-input p-4">
        <h2 className="text-sm font-medium text-muted-foreground">Fulfillment</h2>
        {order.status === 'Paid' && <FulfillOrderButton orderId={order.id} />}
        {order.status === 'Fulfilled' && (
          <span className="text-xs text-emerald-600">Fulfilled</span>
        )}
        {order.status !== 'Paid' && order.status !== 'Fulfilled' && (
          <span className="text-xs text-muted-foreground">
            No fulfillment action available for status: {order.status}
          </span>
        )}
      </section>
    </main>
  )
}