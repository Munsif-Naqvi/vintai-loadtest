import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getOwnedOrder } from '@/features/orders/queries/get-owned-order'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { formatPrice } from '@/lib/currency'
import { getCountryName } from '@/data/countries'
import { getOrderStatusDescription } from '@/features/orders/hooks/status-description'
import { CompleteOrderButton } from '@/features/orders/components/complete-order-button'

interface ResellerOrderDetailPageProps {
  params: Promise<{ orderId: string }>
}

// Authentication/authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders, same as every
// other /reseller/* page. The REAL protection against a reseller
// accessing another reseller's order by changing the URL is
// getOwnedOrder's RLS-backed query (orders_select_buyer:
// buyer_id = auth.uid()), not this page — a nonexistent/not-owned order
// simply returns null and this page 404s, exactly the same outcome
// whether the order doesn't exist at all or just isn't this reseller's.
// This mirrors the supplier order detail page's exact security pattern.
export default async function ResellerOrderDetailPage({
  params,
}: ResellerOrderDetailPageProps) {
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
  // getOwnedOrder already existed (built for the checkout resume page) —
  // reused completely unmodified here, not a new query or a parallel
  // security mechanism. Returns exactly the immutable shipping snapshot
  // stored on the order at purchase time — this function has no
  // awareness of the reseller's current profile/address at all, so
  // there is no code path by which that could be substituted in.
  const order = await getOwnedOrder(supabase, orderId)

  if (!order) {
    notFound()
  }

  // order.country stores the ISO 3166-1 alpha-2 code (e.g. 'GB'), not a
  // display name — resolved here for the reseller to actually read.
  // Falls back to the raw stored value for any pre-migration order that
  // predates the ISO-code convention. Same resolution the supplier
  // detail page already does.
  const countryDisplayName = order.country ? getCountryName(order.country) ?? order.country : null

  // Refinement 4 (2026-08-28): same cover lookup as the reseller orders
  // list, just for this order's one listing_id.
  const [cover] = await getListingCoversByIds(supabase, [order.listing_id])
  const coverUrl = cover
    ? supabase.storage.from('listing-media').getPublicUrl(cover.storage_path).data.publicUrl
    : null

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Link href="/reseller/orders" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← Back to Orders
        </Link>
        <h1 className="text-2xl font-semibold">{order.order_number}</h1>
      </div>

      <section className="flex flex-col gap-1 rounded-md border border-input p-4">
        <h2 className="text-sm font-medium text-muted-foreground">Order</h2>
        <p>Order number: {order.order_number}</p>
        <p>Status: {order.status}</p>
        <p className="text-sm text-muted-foreground">{getOrderStatusDescription(order.status)}</p>
        <p>Order date: {new Date(order.created_at).toLocaleString()}</p>
      </section>

      <section className="flex flex-col gap-1 rounded-md border border-input p-4">
        <h2 className="text-sm font-medium text-muted-foreground">Purchase</h2>
        <div className="flex items-center gap-3">
          <div className="bg-muted flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md">
            {coverUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverUrl} alt="" className="h-full w-full object-cover" />
            )}
          </div>
          <p>{order.listing_title}</p>
        </div>
        <p>Quantity: {order.quantity}</p>
        <p>Unit price: {formatPrice(order.unit_price)}</p>
        <p className="font-medium">Total: {formatPrice(order.total_price)}</p>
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
            {order.address_recognized === true && (
              <p className="mt-2 text-sm text-emerald-600">✓ Address recognized</p>
            )}
            {order.address_recognized === false && (
              <p className="mt-2 text-sm text-muted-foreground">
                This address could not be automatically verified at the time of purchase.
              </p>
            )}
            {/* address_recognized === null: recognition wasn't performed
                at all (e.g. the check was unavailable) — nothing shown,
                same as at checkout, so absence of a check is never
                implied to mean anything about the address itself. */}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            No shipping information on file for this order.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-md border border-input p-4">
        <h2 className="text-sm font-medium text-muted-foreground">Completion</h2>
        {order.status === 'Shipped' && (
          <CompleteOrderButton orderId={order.id} orderNumber={order.order_number} />
        )}
        {order.status === 'Completed' && (
          <span className="text-xs text-emerald-600">Completed</span>
        )}
        {order.status === 'Paid' && (
          <span className="text-xs text-muted-foreground">
            Waiting for the supplier to ship your order. You'll be able to mark the order as Completed once you receive it.
          </span>
        )}
        {order.status === 'Pending' && (
          <span className="text-xs text-muted-foreground">
            Waiting for payment to be confirmed. You can make the order again.
          </span>
        )}
        {order.status === 'Payment Failed' && (
          <span className="text-xs text-muted-foreground">
            Payment failed. You can make the order again.
          </span>
        )}
      </section>
    </main>
  )
}