import type { SupplierOrderView } from '../types'

// Pure derivations over an already-fetched SupplierOrderView[] (from
// getSupplierOrders, already sorted newest-first) — no new query. Paid
// is the exact status the order lifecycle assigns to "payment
// succeeded, ready for the supplier to ship" (see docs/orders.md); this
// does not introduce or imply any new status.
export function getOrdersAwaitingShipment(orders: SupplierOrderView[]): SupplierOrderView[] {
  return orders.filter((order) => order.status === 'Paid')
}

export function getRecentOrders(orders: SupplierOrderView[], limit: number): SupplierOrderView[] {
  return orders.slice(0, limit)
}