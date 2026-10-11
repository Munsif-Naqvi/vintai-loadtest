import type { Order } from '../types'

// Derived from getResellerOrders (newest first, no Pending). Payment
// Failed orders never captured funds, so they're excluded from spend and
// counts.
function isRealOrder(order: Order): boolean {
  return order.status !== 'Payment Failed'
}

export function getTotalSpent(orders: Order[]): number {
  return orders.filter(isRealOrder).reduce((sum, order) => sum + order.total_price, 0)
}

export function getTotalOrdersCount(orders: Order[]): number {
  return orders.filter(isRealOrder).length
}

// Paid = waiting for the supplier to ship.
export function getOrdersAwaitingFulfillment(orders: Order[]): Order[] {
  return orders.filter((order) => order.status === 'Paid')
}

// Completed = the reseller confirmed receipt.
export function getOrdersReceived(orders: Order[]): Order[] {
  return orders.filter((order) => order.status === 'Completed')
}

export function getRecentOrders(orders: Order[], limit: number): Order[] {
  return orders.slice(0, limit)
}
