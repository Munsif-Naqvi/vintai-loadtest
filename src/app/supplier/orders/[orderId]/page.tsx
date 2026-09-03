import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getSupplierOrderDetail } from '@/features/orders/queries/get-supplier-order-detail'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { formatPrice } from '@/lib/currency'
import { getCountryName } from '@/data/countries'
import { getSupplierOrderStatusDescription } from '@/features/orders/hooks/supplier-status-description'
import { Card, CardHeader, CardContent } from '@/components/ui/card'
import { OrderStatusPill } from '@/features/orders/components/order-status-pill'
import { OrderStatusTimeline } from '@/features/orders/components/order-status-timeline'
import { ShipOrderButton } from '@/features/orders/components/ship-order-button'

interface SupplierOrderDetailPageProps {
  params: Promise<{ orderId: string }>
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-border py-2 text-sm last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  )
}

// Authentication/authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders, same as every
// other /supplier/* page. The REAL protection against a supplier
// accessing another supplier's order by changing the URL is
// getSupplierOrderDetail's RLS-backed query, not this page — a
// nonexistent/not-owned order simply returns null and this page 404s,
// exactly the same outcome whether the order doesn't exist or just
// isn't this supplier's.
//
// Restyled for Stage 7 (supplier orders UI migration), using the
// approved wireframe's order-paid/order-fulfilled/order-completed
// screens as visual reference, and mirroring ResellerOrderDetail's
// (Stage 2) already-approved conventions: the shipping-address card is
// shown unconditionally for every status (it's a real, immutable
// snapshot regardless of outcome — see docs/orders.md), while the
// "Shipping action" card only exists at all for the statuses that
// actually have something to do or say (Paid/Shipped) — matching the
// reseller page's own "no card for nothing to do" pattern, and
// incidentally also matching the wireframe's own Completed screen,
// which shows no such card either. getSupplierOrderDetail is unchanged.
export default async function SupplierOrderDetailPage({
  params,
}: SupplierOrderDetailPageProps) {
  const { orderId } = await params
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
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
  const buyerName = order.buyer_display_name ?? 'the buyer'

  // Refinement 4 (2026-08-28): same cover lookup as the orders list,
  // just for this order's one listing_id.
  const [cover] = await getListingCoversByIds(supabase, [order.listing_id])
  const coverUrl = cover
    ? supabase.storage.from('listing-media').getPublicUrl(cover.storage_path).data.publicUrl
    : null

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <Link
        href="/supplier/orders"
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
      >
        ← Back to Orders
      </Link>

      <Card className="gap-3 pb-5">
        <CardHeader className="gap-2 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <div className="bg-muted flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md">
              {coverUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={coverUrl} alt="" className="h-full w-full object-cover" />
              )}
            </div>
            <div>
              <p className="text-muted-foreground text-xs font-semibold uppercase tracking-wide">
                Order {order.order_number}
              </p>
              <p className="text-lg font-semibold">
                {order.quantity}× {order.listing_title}
              </p>
            </div>
          </div>
          <OrderStatusPill status={order.status} className="mt-1 w-fit" />
          <p className="text-muted-foreground text-sm">
            {getSupplierOrderStatusDescription(order.status, buyerName)}
          </p>
        </CardHeader>
        <CardContent>
          <DetailRow label="Buyer" value={order.buyer_display_name ?? 'Buyer'} />
          <DetailRow label="Order date" value={new Date(order.created_at).toLocaleString()} />
          <DetailRow label="Unit price" value={formatPrice(order.unit_price)} />
          <DetailRow label="Quantity" value={order.quantity} />
          <DetailRow
            label="Total"
            value={<span className="text-base">{formatPrice(order.total_price)}</span>}
          />
        </CardContent>
      </Card>

      <Card className="gap-2 py-5">
        <CardHeader className="pb-0">
          <p className="text-sm font-semibold">Order status</p>
        </CardHeader>
        <CardContent>
          <OrderStatusTimeline status={order.status} role="supplier" />
        </CardContent>
      </Card>

      <Card className="gap-2 py-5">
        <CardHeader className="pb-0">
          <p className="text-sm font-semibold">Ship to</p>
        </CardHeader>
        <CardContent>
          {order.recipient_name ? (
            <p className="text-sm leading-relaxed">
              {order.recipient_name}
              <br />
              {order.phone}
              <br />
              {order.address}
              {order.address_line_2 && (
                <>
                  <br />
                  {order.address_line_2}
                </>
              )}
              <br />
              {order.city}
              {order.state && `, ${order.state}`} {order.postal_code}
              <br />
              {countryDisplayName}
            </p>
          ) : (
            <p className="text-muted-foreground text-sm">
              No shipping information on file for this order.
            </p>
          )}
          {order.address_recognized === true && (
            <p className="text-success mt-2 text-sm">✓ Address recognized</p>
          )}
          {order.address_recognized === false && (
            <p className="text-muted-foreground mt-2 text-sm">
              This address could not be automatically verified at the time of purchase.
            </p>
          )}
          {/* address_recognized === null: recognition wasn't performed at
              all — nothing shown, matching ResellerOrderDetail's exact
              same tri-state handling (a check that didn't happen is
              never implied to mean anything about the address). */}
        </CardContent>
      </Card>

      {order.status === 'Paid' && (
        <Card className="gap-2 py-5">
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm font-semibold">Shipping action</p>
            <p className="text-muted-foreground text-xs">
              Once you&apos;ve packed and shipped this, mark it as shipped so {buyerName} knows to
              expect it.
            </p>
            <ShipOrderButton
              orderId={order.id}
              orderNumber={order.order_number}
              recipientName={order.recipient_name}
              variant="default"
              size="default"
              className="w-full"
            />
          </CardContent>
        </Card>
      )}

      {order.status === 'Shipped' && (
        <Card className="gap-2 py-5">
          <CardContent>
            <p className="text-muted-foreground text-xs">
              No further action needed — the shipping action is no longer shown for this order.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
