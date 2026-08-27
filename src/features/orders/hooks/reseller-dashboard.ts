import type { Order } from '../types'

// Pure derivations over an already-fetched Order[] (from
// getResellerOrders, already sorted newest-first, scoped to the calling
// reseller by RLS) — no new query, same pattern as
// dashboard-orders.ts's supplier-side derivations. Payment Failed orders
// never captured funds, so they're excluded from spend and the "total
// orders" count — both are meant to reflect real purchases, not failed
// attempts. getResellerOrders() already excludes 'Pending', so no
// separate check for that status is needed here.
function isRealOrder(order: Order): boolean {
  return order.status !== 'Payment Failed'
}

export function getTotalSpent(orders: Order[]): number {
  return orders.filter(isRealOrder).reduce((sum, order) => sum + order.total_price, 0)
}

export function getTotalOrdersCount(orders: Order[]): number {
  return orders.filter(isRealOrder).length
}

// 'Paid' is the exact status the order lifecycle assigns to "payment
// succeeded, waiting for the supplier to ship" (see
// getOrderStatusDescription and docs/orders.md) — the reseller-side
// mirror of the supplier dashboard's getOrdersAwaitingShipment.
export function getOrdersAwaitingFulfillment(orders: Order[]): Order[] {
  return orders.filter((order) => order.status === 'Paid')
}

// 'Completed' is the status a reseller sets themselves via
// CompleteOrderButton to confirm they've received the order (see
// getOrderStatusDescription: "You have confirmed receipt of this
// order.") — not a new state, just counting the existing one.
export function getOrdersReceived(orders: Order[]): Order[] {
  return orders.filter((order) => order.status === 'Completed')
}

export function getRecentOrders(orders: Order[], limit: number): Order[] {
  return orders.slice(0, limit)
}
