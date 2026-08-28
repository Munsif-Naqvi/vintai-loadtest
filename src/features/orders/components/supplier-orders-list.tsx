'use client'

import { useState } from 'react'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { cn } from '@/utils/utils'
import { getOrdersAwaitingShipment } from '../hooks/dashboard-orders'
import { SupplierOrderRow } from './supplier-order-row'
import type { SupplierOrderView } from '../types'

interface SupplierOrdersListProps {
  orders: SupplierOrderView[]
  coverUrlByListingId: Record<string, string>
}

type Filter = 'All' | 'Awaiting shipment' | 'Shipped' | 'Completed'

function EmptyIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6h14l-1.5 11h-11L4 6z" />
      <path d="M8 6V4.5a3 3 0 016 0V6" />
    </svg>
  )
}

// Maps the wireframe's filter-row + table-card onto the orders already
// fetched by the page (getSupplierOrders, unchanged) — filtering here is
// a pure, client-side display filter over that already-fetched array,
// not a new query. "Awaiting shipment" reuses the exact same
// getOrdersAwaitingShipment() derivation the dashboard already uses
// (Pre-Stage 6/Stage 6) rather than a second definition of what that
// means. Orders in Pending/Payment Failed status (which the wireframe's
// three named chips don't cover) are still fully visible under "All" —
// nothing is hidden, only the named quick filters don't match them.
//
// The wireframe's own empty-state copy ("Once a reseller buys during
// one of your live sessions...") conflicts with the real domain: a
// reseller can buy a listing directly off the marketplace with no live
// session involved at all (see docs/orders.md). Adapted below rather
// than reproduced verbatim.
export function SupplierOrdersList({ orders, coverUrlByListingId }: SupplierOrdersListProps) {
  const [filter, setFilter] = useState<Filter>('All')

  if (orders.length === 0) {
    return (
      <EmptyState
        icon={<EmptyIcon />}
        title="No orders yet"
        description="Once a reseller buys one of your listings, it'll show up here ready to ship."
      />
    )
  }

  const awaitingShipment = getOrdersAwaitingShipment(orders)
  const shipped = orders.filter((order) => order.status === 'Shipped')
  const completed = orders.filter((order) => order.status === 'Completed')

  const filteredOrders =
    filter === 'Awaiting shipment'
      ? awaitingShipment
      : filter === 'Shipped'
        ? shipped
        : filter === 'Completed'
          ? completed
          : orders

  const chips: Array<{ label: Filter; count?: number }> = [
    { label: 'All' },
    { label: 'Awaiting shipment', count: awaitingShipment.length },
    { label: 'Shipped' },
    { label: 'Completed' },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {chips.map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={() => setFilter(chip.label)}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors',
              filter === chip.label
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-background text-muted-foreground border-border hover:bg-muted'
            )}
          >
            {chip.label}
            {chip.count !== undefined && ` (${chip.count})`}
          </button>
        ))}
      </div>

      {filteredOrders.length === 0 ? (
        <Card className="p-5">
          <p className="text-muted-foreground text-sm">No orders match this filter.</p>
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          {filteredOrders.map((order) => (
            <SupplierOrderRow
              key={order.id}
              order={order}
              coverUrl={coverUrlByListingId[order.listing_id] ?? null}
            />
          ))}
        </Card>
      )}
    </div>
  )
}
