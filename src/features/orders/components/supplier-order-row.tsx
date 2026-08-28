import Link from "next/link"
import { formatPrice } from "@/lib/currency"
import { OrderStatusPill } from "./order-status-pill"
import { ShipOrderButton } from "./ship-order-button"
import type { SupplierOrderView } from "../types"

interface SupplierOrderRowProps {
  order: SupplierOrderView
  coverUrl: string | null
}

function PlaceholderThumbIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <circle cx="5.5" cy="6.5" r="1" />
      <path d="M14 10l-3.5-3.5L6 11" />
    </svg>
  )
}

// Maps the wireframe's .order-row onto the real SupplierOrderView shape
// getSupplierOrders() already returns. Refinement 4 (2026-08-28): the
// cover-photo gap noted here previously is now closed for this row (and
// for the dashboard's recent-orders row, per that component's own
// comment) — coverUrl is looked up separately by the page via
// getListingCoversByIds, keyed by order.listing_id, since
// getSupplierOrders itself still selects no media join. Falls back to
// the same placeholder icon only when the listing genuinely has no
// cover. Reuses OrderStatusPill (Stage 2) and ShipOrderButton (unchanged
// action/logic, only its own presentational props were extended) rather
// than reimplementing either.
export function SupplierOrderRow({ order, coverUrl }: SupplierOrderRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 sm:gap-4 sm:px-5">
      <div className="bg-muted text-muted-foreground relative flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md">
        {coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <PlaceholderThumbIcon />
        )}
      </div>

      <Link href={`/supplier/orders/${order.id}`} className="min-w-0 flex-1 basis-40 hover:underline">
        <p className="text-muted-foreground truncate text-xs font-semibold">{order.order_number}</p>
        <p className="truncate text-sm font-semibold">
          {order.quantity}× {order.listing_title}
        </p>
        <p className="text-muted-foreground truncate text-xs">
          {order.buyer_display_name ?? "Buyer"} · {new Date(order.created_at).toLocaleDateString()}
        </p>
      </Link>

      <div className="ml-auto flex shrink-0 items-center gap-3">
        <p className="text-sm font-bold">{formatPrice(order.total_price)}</p>
        <OrderStatusPill status={order.status} />
        {order.status === "Paid" && (
          <ShipOrderButton
            orderId={order.id}
            orderNumber={order.order_number}
            recipientName={order.recipient_name}
          />
        )}
      </div>
    </div>
  )
}
