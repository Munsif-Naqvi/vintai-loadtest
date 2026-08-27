import Link from "next/link"
import { Card } from "@/components/ui/card"
import { formatPrice } from "@/lib/currency"
import { OrderStatusPill } from "./order-status-pill"
import type { Order } from "../types"

interface ResellerRecentOrdersCardProps {
  orders: Order[]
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

// Reseller counterpart of RecentOrdersCard, over getResellerOrders()
// (already sorted newest-first, sliced via getRecentOrders in
// reseller-dashboard.ts) — no new query. Reuses OrderStatusPill exactly
// as the supplier card does. Unlike SupplierOrderView, the reseller's
// Order carries no supplier/business-name join — the same gap already
// documented in ResellerOrderList — so, like that list, this shows the
// listing title as the primary identifier and omits a supplier line
// rather than fabricating one.
export function ResellerRecentOrdersCard({ orders }: ResellerRecentOrdersCardProps) {
  if (orders.length === 0) {
    return (
      <Card className="p-5">
        <p className="text-muted-foreground text-sm">No orders yet.</p>
      </Card>
    )
  }

  return (
    <Card className="gap-0 py-0">
      {orders.map((order) => (
        <Link
          key={order.id}
          href={`/reseller/orders/${order.id}`}
          className="hover:bg-muted flex items-center gap-3 border-b border-border px-5 py-3 last:border-b-0"
        >
          <div className="bg-muted text-muted-foreground flex h-12 w-10 shrink-0 items-center justify-center rounded-md">
            <PlaceholderThumbIcon />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{order.listing_title}</p>
            <p className="text-muted-foreground truncate text-xs">
              {order.order_number} · {new Date(order.created_at).toLocaleDateString()}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <p className="text-sm font-semibold">{formatPrice(order.total_price)}</p>
            <OrderStatusPill status={order.status} />
          </div>
        </Link>
      ))}
    </Card>
  )
}
