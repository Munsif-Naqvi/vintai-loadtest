import type { OrderStatus } from '../types'

// Sibling of status-description.ts's getOrderStatusDescription — that
// function is written from the RESELLER's perspective ("waiting for the
// supplier to ship your order"), which would read as actively wrong on
// the supplier's own view of the same order (they are the supplier).
// This is the supplier-facing equivalent, single source of truth for
// this audience the same way the reseller one already is for theirs.
// Copy for Paid/Shipped/Completed matches the approved wireframe's own
// status-explain text verbatim; Pending/Payment Failed have no wireframe
// example (the wireframe shows no supplier-facing order in either
// state) so their wording matches this feature's existing tone instead.
// Does not introduce or imply any new state.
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
