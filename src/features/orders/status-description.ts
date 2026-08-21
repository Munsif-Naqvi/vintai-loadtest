import type { OrderStatus } from './types'

// Plain-language description of what each locked order state means for
// a reseller. Single source of truth — not duplicated inline on the
// detail page — so the five states are described consistently anywhere
// this is used. Does not introduce or imply any new state; purely
// descriptive text for the five states that already exist.
export function getOrderStatusDescription(status: OrderStatus): string {
  switch (status) {
    case 'Pending':
      return 'Payment is being processed.'
    case 'Paid':
      return 'Payment received. Waiting for the supplier to ship your order.'
    case 'Fulfilled':
      return 'The supplier has shipped your order.'
    case 'Completed':
      return 'You have confirmed receipt of this order.'
    case 'Payment Failed':
      return 'Payment for this order did not succeed.'
  }
}