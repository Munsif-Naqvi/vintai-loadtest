import Link from "next/link"
import { Card } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { formatPrice } from "@/lib/currency"
import { OrderStatusPill } from "./order-status-pill"
import type { Order } from "../types"

interface ResellerOrderListProps {
  orders: Order[]
}

function ReceiptIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6h14l-1.5 11h-11L4 6z" />
      <path d="M8 6V4.5a3 3 0 016 0V6" />
    </svg>
  )
}

// Composes Stage 1A primitives (Card, EmptyState) with this feature's
// own domain knowledge (OrderStatusPill, formatPrice, order fields).
// Receives already-fetched data as a plain prop — no query, no Server
// Action, no Supabase reference of any kind lives in this file. The
// supplier's business name is NOT shown here (unlike the approved
// wireframe's "DenimKing Manchester" line) — the current orders query
// selects orders.* only, with no join to the owning listing/supplier,
// so that field genuinely isn't available yet. Adding a join purely to
// match this one piece of wireframe content would be a real data-layer
// change, which this migration's own scope explicitly excludes ("do
// not add new functionality," "preserve existing queries unless
// absolutely necessary"). Reported as a found gap, not silently
// invented or silently dropped without mention.
export function ResellerOrderList({ orders }: ResellerOrderListProps) {
  if (orders.length === 0) {
    return (
      <EmptyState
        icon={<ReceiptIcon />}
        title="You haven't placed any orders yet"
        description="When you buy from a live session, your orders will show up here."
        action={
          <Link
            href="/live"
            className="bg-primary text-primary-foreground mt-1 rounded-lg px-4 py-2 text-sm font-semibold"
          >
            Find something live
          </Link>
        }
      />
    )
  }

  return (
    <Card className="divide-border divide-y overflow-hidden py-0">
      {orders.map((order) => (
        <Link
          key={order.id}
          href={`/reseller/orders/${order.id}`}
          className="hover:bg-muted flex items-center gap-3.5 px-5 py-4 transition-colors"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-sm font-semibold">{order.listing_title}</p>
              <span className="text-muted-foreground shrink-0 text-xs">{order.order_number}</span>
            </div>
            <p className="text-muted-foreground mt-0.5 text-xs">
              Qty {order.quantity} · {new Date(order.created_at).toLocaleDateString()}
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