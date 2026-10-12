import type { OrderStatus } from '../types'

// Reseller-facing description of each order status.
export function getOrderStatusDescription(status: OrderStatus): string {
  switch (status) {
    case 'Pending':
      return 'Payment is being processed.'
    case 'Paid':
      return 'Payment received. Waiting for the supplier to ship your order.'
    case 'Shipped':
      return 'The supplier has shipped your order.'
    case 'Completed':
      return 'You have confirmed receipt of this order.'
    case 'Payment Failed':
      return 'Payment for this order did not succeed.'
  }
}