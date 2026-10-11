import type { OrderStatus } from '../types'

// Supplier-facing counterpart of getOrderStatusDescription (which is
// written for the reseller).
export function getSupplierOrderStatusDescription(
  status: OrderStatus,
  buyerName: string
): string {
  switch (status) {
    case 'Pending':
      return 'Payment is still being processed for this order.'
    case 'Paid':
      return 'Payment succeeded - this order is ready for you to ship.'
    case 'Shipped':
      return `You've marked this shipped. Waiting on ${buyerName} to confirm receipt.`
    case 'Completed':
      return `${buyerName} confirmed receipt. This order is fully closed out - nothing further required from you.`
    case 'Payment Failed':
      return 'Payment for this order did not succeed.'
  }
}
