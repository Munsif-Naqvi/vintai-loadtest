export type OrderStatus = 'Pending' | 'Paid' | 'Shipped' | 'Completed' | 'Payment Failed'

// Shipping snapshot taken at purchase time. country is the ISO code
// (e.g. 'GB'); getCountryName() resolves it for display.
export interface OrderShippingSnapshot {
  recipient_name: string | null
  phone: string | null
  address: string | null
  address_line_2: string | null
  city: string | null
  state: string | null
  postal_code: string | null
  country: string | null
  // Informational only. null means recognition wasn't performed, not
  // "checked and failed".
  address_recognized: boolean | null
}

// Checkout form input (same fields as the snapshot).
export interface ShippingInput {
  recipientName: string
  phone: string
  addressLine1: string
  addressLine2: string | null
  city: string
  state: string | null
  postalCode: string
  // ISO code from the country dropdown.
  country: string
}

export interface Order extends OrderShippingSnapshot {
  id: string
  order_number: string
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

// client_secret is safe to send to the browser: it only confirms this
// one PaymentIntent.
export type InitiatePurchaseResult =
  | { success: true; clientSecret: string; orderId: string; addressRecognized: boolean | null }
  | { success: false; error: string }

// Outcomes of claim_inventory_for_payment_intent (claims inventory only;
// doesn't mark Paid). 'already_claimed': still Pending but this order
// already holds its stock, so nothing was decremented.
export type InventoryClaimOutcome =
  | 'claimed'
  | 'already_claimed'
  | 'already_paid'
  | 'not_pending'
  | 'insufficient_inventory'
  | 'not_found'

// Outcomes of confirm_order_paid, called only after capture is
// confirmed. 'invalid_state' (captured but already Payment Failed) needs
// manual reconciliation.
export type ConfirmPaidOutcome = 'confirmed' | 'already_paid' | 'invalid_state' | 'not_found'

// 'not_found' also covers orders the supplier doesn't own.
export type ShippedOrderOutcome = 'shipped' | 'already_shipped' | 'not_paid' | 'not_found'

export type ShipOrderResult =
  | { success: true; outcome: ShippedOrderOutcome }
  | { success: false; error: string }

// 'not_found' also covers orders the reseller doesn't own.
export type CompleteOrderOutcome =
  | 'completed'
  | 'already_completed'
  | 'not_shipped'
  | 'not_found'

export type CompleteOrderResult =
  | { success: true; outcome: CompleteOrderOutcome }
  | { success: false; error: string }

// Order plus the buyer's public display_name, for the supplier's views.
export interface SupplierOrderView extends Order {
  buyer_display_name: string | null
}