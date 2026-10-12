import type { SupplierOrderView } from '../types'

// Derived from getSupplierOrders (newest first). Paid = ready to ship.
export function getOrdersAwaitingShipment(orders: SupplierOrderView[]): SupplierOrderView[] {
  return orders.filter((order) => order.status === 'Paid')
}

export function getRecentOrders(orders: SupplierOrderView[], limit: number): SupplierOrderView[] {
  return orders.slice(0, limit)
}