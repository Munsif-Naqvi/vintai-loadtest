export type OrderStatus = 'Pending' | 'Paid' | 'Fulfilled' | 'Completed' | 'Payment Failed'

export interface Order {
  id: string
  listing_id: string
  buyer_id: string
  quantity: number
  unit_price: number
  total_price: number
  listing_title: string
  status: OrderStatus
  stripe_payment_intent_id: string
  created_at: string
  updated_at: string
}

// Returned to the browser to complete payment (e.g. via Stripe Elements
// in a future milestone — building that UI is explicitly out of scope
// here). client_secret is safe to expose: it is a single-use token
// scoped to confirming this one PaymentIntent, not a credential — this
// is Stripe's own intended client-facing mechanism, distinct from the
// secret key, which never leaves the server.
export type InitiatePurchaseResult =
  | { success: true; clientSecret: string; orderId: string }
  | { success: false; error: string }

// Returned by claim_inventory_for_payment_intent (renamed from
// claim_inventory_and_finalize_order in the F1 audit corrections — it no
// longer finalizes the order as Paid, only claims inventory). Mirrors
// the RPC's documented outcome values exactly, never re-derived or
// guessed at in application code.
export type InventoryClaimOutcome =
  | 'claimed'
  | 'already_paid'
  | 'not_pending'
  | 'insufficient_inventory'
  | 'not_found'

// Returned by confirm_order_paid — called only after capture is
// positively confirmed, never speculatively. 'invalid_state' means a
// genuine inconsistency (Stripe says captured, but the order was already
// resolved to Payment Failed) that must be logged for manual
// reconciliation, never silently resolved either direction.
export type ConfirmPaidOutcome = 'confirmed' | 'already_paid' | 'invalid_state' | 'not_found'