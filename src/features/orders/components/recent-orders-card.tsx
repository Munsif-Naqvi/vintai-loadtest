import Link from "next/link"
import { Card } from "../../../components/ui/card"
import { OrderStatusPill } from "./order-status-pill"
import type { SupplierOrderView } from "../types"

interface RecentOrdersCardProps {
  orders: SupplierOrderView[]
  coverUrlByListingId: Record<string, string>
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

// Maps the wireframe's Recent Orders table-card onto the existing
// getRecentOrders() derivation (getSupplierOrders, already sorted
// newest-first, sliced to a small limit) and the bulk cover lookup for
// the current order set. This keeps the data flow consistent with the
// rest of the supplier dashboard: photo URLs are looked up once by
// listing_id, then each row renders its real cover or the same generic
// fallback only when no cover exists.
export function RecentOrdersCard({ orders, coverUrlByListingId }: RecentOrdersCardProps) {
  if (orders.length === 0) {
    return (
      <Card className="p-5">
        <p className="text-muted-foreground text-sm">No orders yet.</p>
      </Card>
    )
  }

  return (
    <Card className="gap-0 py-0">
      {orders.map((order) => {
        const coverUrl = coverUrlByListingId[order.listing_id] ?? null

        return (
        <Link
          key={order.id}
          href={`/supplier/orders/${order.id}`}
          className="hover:bg-muted flex items-center gap-3 border-b border-border px-5 py-3 last:border-b-0"
        >
          <div className="bg-muted text-muted-foreground relative flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md">
            {coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <PlaceholderThumbIcon />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">
              {order.order_number} · {order.listing_title}
            </p>
            <p className="text-muted-foreground truncate text-xs">
              {order.buyer_display_name ?? "Unknown buyer"}
            </p>
          </div>
          <OrderStatusPill
            status={order.status}
            label={order.status === 'Paid' ? 'Yet to ship' : undefined}
            className="shrink-0"
          />
        </Link>
        )
      })}
    </Card>
  )
}
