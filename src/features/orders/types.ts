export type OrderStatus = 'Pending' | 'Paid' | 'Fulfilled' | 'Completed' | 'Payment Failed'

// The shipping snapshot taken at purchase time. state/address_line_2 are
// nullable — county/region/state and a second address line genuinely
// don't exist for every address. country stores the ISO 3166-1 alpha-2
// code (e.g. 'GB'), not the display name — getCountryName() resolves it
// for display. Matches the columns added across
// 20260821010000_order_shipping_snapshot.sql and
// 20260822000000_order_address_line_2.sql exactly.
export interface OrderShippingSnapshot {
  recipient_name: string | null
  phone: string | null
  address: string | null
  address_line_2: string | null
  city: string | null
  state: string | null
  postal_code: string | null
  country: string | null
  // Google Geocoding recognition result at purchase time. Informational
  // only, never a purchase gate — see the migration's comment. null
  // means recognition wasn't performed at all (Google unavailable), not
  // "checked and failed."
  address_recognized: boolean | null
}

// What the buyer actually supplies at checkout — same shape as
// OrderShippingSnapshot, kept as a distinct type since this one
// represents form input (postalCode/addressLine1 required at the
// application level; state/addressLine2 remain optional) rather than a
// possibly-absent stored value.
export interface ShippingInput {
  recipientName: string
  phone: string
  addressLine1: string
  addressLine2: string | null
  city: string
  state: string | null
  postalCode: string
  // ISO 3166-1 alpha-2 code (e.g. 'GB'), selected from the constrained
  // country dropdown — never arbitrary free text.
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

// Returned to the browser to complete payment (e.g. via Stripe Elements
// in a future milestone — building that UI is explicitly out of scope
// here). client_secret is safe to expose: it is a single-use token
// scoped to confirming this one PaymentIntent, not a credential — this
// is Stripe's own intended client-facing mechanism, distinct from the
// secret key, which never leaves the server.
export type InitiatePurchaseResult =
  | { success: true; clientSecret: string; orderId: string; addressRecognized: boolean | null }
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

// Returned by fulfill_order (Milestone F2). Mirrors the RPC's documented
// outcome values exactly. 'not_found' deliberately covers both a
// genuinely nonexistent order AND one that exists but isn't owned by the
// calling supplier — the RPC never distinguishes these to the caller.
export type FulfillOrderOutcome = 'fulfilled' | 'already_fulfilled' | 'not_paid' | 'not_found'

export type FulfillOrderResult =
  | { success: true; outcome: FulfillOrderOutcome }
  | { success: false; error: string }

// Returned by complete_order (order completion flow). Same mirroring
// convention as FulfillOrderOutcome/Result — 'not_found' covers both a
// genuinely nonexistent order AND one that exists but isn't owned by the
// calling reseller.
export type CompleteOrderOutcome =
  | 'completed'
  | 'already_completed'
  | 'not_fulfilled'
  | 'not_found'

export type CompleteOrderResult =
  | { success: true; outcome: CompleteOrderOutcome }
  | { success: false; error: string }

// Order + the buyer's public display_name, joined via the existing
// orders.buyer_id -> public.users.id foreign key. display_name is
// genuinely public (users_select_public: using (true)) — no new RLS,
// no schema change. Supplier-facing only: this is what lets a supplier
// tell two orders for the same listing apart, alongside the order's own
// id/created_at (see SupplierOrdersPage for how these are shown
// together — display_name alone doesn't disambiguate two separate
// orders from the same buyer).
export interface SupplierOrderView extends Order {
  buyer_display_name: string | null
}