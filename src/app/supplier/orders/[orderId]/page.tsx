import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getSupplierOrderDetail } from '@/features/orders/queries/get-supplier-order-detail'
import { formatPrice } from '@/lib/currency'
import { getCountryName } from '@/data/countries'
import { ShipOrderButton } from '@/features/orders/components/ship-order-button'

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

  // order.country stores the ISO 3166-1 alpha-2 code (e.g. 'GB'), not a
  // display name — resolved here for the supplier to actually read.
  // Falls back to the raw stored value for any pre-migration order that
  // predates the ISO-code convention.
  const countryDisplayName = order.country ? getCountryName(order.country) ?? order.country : null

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
            <p>{order.address}</p>
            {order.address_line_2 && <p>{order.address_line_2}</p>}
            <p>{order.city}</p>
            {order.state && <p>{order.state}</p>}
            <p>{order.postal_code}</p>
            <p>{countryDisplayName}</p>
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
        <p>Unit price: {formatPrice(order.unit_price)}</p>
        <p className="font-medium">Total: {formatPrice(order.total_price)}</p>
      </section>

      <section className="flex flex-col gap-2 rounded-md border border-input p-4">
        <h2 className="text-sm font-medium text-muted-foreground">Shipping Status</h2>
        {order.status === 'Paid' && (
          <ShipOrderButton
                  orderId={order.id}
                  orderNumber={order.order_number}
                  recipientName={order.recipient_name}
                />
        )}
        {order.status === 'Shipped' && (
          <span className="text-xs text-emerald-600">Shipped</span>
        )}
        {order.status !== 'Paid' && order.status !== 'Shipped' && (
          <span className="text-xs text-muted-foreground">
            No shipping action available for status: {order.status}
          </span>
        )}
      </section>
    </main>
  )
}