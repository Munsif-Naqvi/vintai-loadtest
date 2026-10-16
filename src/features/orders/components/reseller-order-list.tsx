import Link from "next/link";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatPrice } from "@/lib/currency";
import { OrderStatusPill } from "./order-status-pill";
import type { Order } from "../types";

interface ResellerOrderListProps {
  orders: Order[];
  coverUrlByListingId: Map<string, string>;
  // When filters are active, an empty list means "nothing matches", not
  // "no orders yet"; resetHref clears them.
  filtersActive?: boolean;
  resetHref?: string;
}

function ReceiptIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 22 22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 6h14l-1.5 11h-11L4 6z" />
      <path d="M8 6V4.5a3 3 0 016 0V6" />
    </svg>
  );
}

// Presentational only. No supplier name: the orders query has no
// supplier join. Covers come from a separate page-level lookup.
export function ResellerOrderList({
  orders,
  coverUrlByListingId,
  filtersActive = false,
  resetHref = "/reseller/orders",
}: ResellerOrderListProps) {
  if (orders.length === 0 && filtersActive) {
    return (
      <Card className="py-0">
        <EmptyState
          icon={<ReceiptIcon />}
          title="No orders match these filters"
          description="Try another status, or search for a different order number or item."
          action={
            <Link href={resetHref} className={buttonVariants({ variant: "outline" })}>
              Clear filters
            </Link>
          }
        />
      </Card>
    );
  }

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
    );
  }

  return (
    <Card className="divide-border divide-y overflow-hidden py-0">
      <p className="text-muted-foreground px-5 py-2.5 text-xs" aria-live="polite">
        {orders.length === 1 ? "1 order" : `${orders.length} orders`}
        {filtersActive ? (orders.length === 1 ? " matches your filters" : " match your filters") : ""}
      </p>
      {orders.map((order) => {
        const coverUrl = coverUrlByListingId.get(order.listing_id) ?? null;
        return (
          <Link
            key={order.id}
            href={`/reseller/orders/${order.id}`}
            className="hover:bg-muted flex items-center gap-3.5 px-5 py-4 transition-colors"
          >
            <div className="bg-muted flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md">
              {coverUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={coverUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-semibold">
                  {order.listing_title}
                </p>
                <span className="text-muted-foreground shrink-0 text-xs">
                  {order.order_number}
                </span>
              </div>
              <p className="text-muted-foreground mt-0.5 text-xs">
                Qty {order.quantity} ·{" "}
                {new Date(order.created_at).toLocaleDateString()}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <p className="text-sm font-semibold">
                {formatPrice(order.total_price)}
              </p>
              <OrderStatusPill status={order.status} />
            </div>
          </Link>
        );
      })}
    </Card>
  );
}
