import Link from "next/link"
import { Card, CardHeader, CardContent } from "@/components/ui/card"
import { formatPrice } from "@/lib/currency"
import { getCountryName } from "@/data/countries"
import { getOrderStatusDescription } from "../hooks/status-description"
import { OrderStatusPill } from "./order-status-pill"
import { OrderStatusTimeline } from "./order-status-timeline"
import { CompleteOrderButton } from "./complete-order-button"
import type { Order } from "../types"

interface ResellerOrderDetailProps {
  order: Order
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-border py-2 text-sm last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  )
}

// Composes Stage 1A primitives with existing, unchanged domain helpers
// (getCountryName, getOrderStatusDescription) and the existing
// CompleteOrderButton — none of that logic was touched, only how it's
// arranged visually. Receives the already-fetched Order as a plain
// prop; no query, action, or Supabase reference lives in this file.
//
// The Completion card is deliberately shown ONLY for status === 'Shipped',
// matching the approved wireframe exactly: its "Detail — Paid" and
// "Detail — Completed" screens show no third card at all — the header's
// own status description already communicates the current state, and no
// extra "nothing to do yet" messaging is shown beyond that.
export function ResellerOrderDetail({ order }: ResellerOrderDetailProps) {
  const countryDisplayName = order.country ? getCountryName(order.country) ?? order.country : null

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/reseller/orders"
        className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1 text-sm font-medium"
      >
        ← Back to My Orders
      </Link>

      <Card className="gap-3 pb-5">
        <CardHeader className="gap-2 border-b border-border pb-4">
          <p className="text-muted-foreground text-xs font-semibold uppercase tracking-wide">
            Order {order.order_number}
          </p>
          <p className="text-lg font-semibold">{order.listing_title}</p>
          <OrderStatusPill status={order.status} className="mt-1 w-fit" />
          <p className="text-muted-foreground text-sm">{getOrderStatusDescription(order.status)}</p>
        </CardHeader>
        <CardContent>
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
          <OrderStatusTimeline status={order.status} role="reseller" />
        </CardContent>
      </Card>

      <Card className="gap-2 py-5">
        <CardHeader className="pb-0">
          <p className="text-sm font-semibold">Shipping to</p>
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
              all — nothing shown, unchanged from the pre-migration
              behavior, since absence of a check should never be implied
              to mean anything about the address itself. */}
        </CardContent>
      </Card>

      {order.status === "Shipped" && (
        <Card className="gap-2 py-5">
          <CardContent className="flex flex-col gap-2">
            <p className="text-sm font-semibold">Completion</p>
            <p className="text-muted-foreground text-xs">
              VintAI doesn&apos;t track delivery directly — confirming lets the supplier and
              VintAI know the order is complete.
            </p>
            <CompleteOrderButton orderId={order.id} orderNumber={order.order_number} />
          </CardContent>
        </Card>
      )}
    </div>
  )
}