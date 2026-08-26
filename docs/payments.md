# Payments

Stripe architecture, the manual-capture flow, GBP handling, and how payment interacts with inventory. This is the most audited, most carefully-hardened part of the codebase — read the actual webhook handler (`app/api/stripe/webhook/route.ts`) before changing anything here, not just this document.

## Why Manual Capture

`initiatePurchase()` creates the PaymentIntent with `capture_method: 'manual'` — the card is *authorized* (funds held) but not yet charged. This exists specifically to let inventory availability gate whether the charge actually happens at all: funds are only captured **after** this specific order has successfully claimed real inventory, not merely after the buyer's card checks out. This is what prevents ever charging someone for an item that turned out to be sold out by a faster buyer.

## The Full Sequence

1. **Checkout** — `initiatePurchase()` creates the manual-capture PaymentIntent and a `Pending` order row. No inventory has moved yet.
2. **Authorization succeeds** — Stripe fires `payment_intent.amount_capturable_updated`. This is a **webhook-driven event**, not something the checkout page itself waits on or triggers directly.
3. **Inventory claim** — the webhook calls `claim_inventory_for_payment_intent()`, an atomic RPC. This is the actual moment `available_quantity` is decremented — not at checkout-form submission, not at PaymentIntent creation. Outcome is either `claimed` or `insufficient_inventory`.
4. **On `claimed`** — the webhook calls `stripe.paymentIntents.capture()` (actually charging the card), then `confirm_order_paid()` to move the order to `Paid`.
5. **On `insufficient_inventory`** (lost the race to a faster buyer) — the webhook **cancels** the PaymentIntent (releasing the hold; the buyer is never charged), and the claim RPC itself transitions the order to `Payment Failed`. The order row is **never deleted** — it remains a complete, auditable record of a purchase attempt that didn't succeed, exactly like any other `Payment Failed` order.
6. **`payment_intent.payment_failed`** and **`payment_intent.canceled`** webhook events both map to the same `mark_order_payment_failed()` RPC.

## Handling Genuine Ambiguity — Do Not Assume Success or Failure

If the `capture()` call itself throws, that does **not** necessarily mean the charge failed — a network/timeout error can occur after Stripe has already processed the request successfully. The handler does not guess in either direction: it calls `reconcileAmbiguousCapture()`, which retrieves the PaymentIntent's **authoritative state directly from Stripe** and only then decides what to do. If that state is still ambiguous, the handler takes **no destructive action at all** rather than risk marking a genuinely-paid order as failed (or vice versa). This exact pattern — verify against the source of truth before acting on an error you can't fully interpret — should be the model for any future payment-adjacent error handling here.

## Security

The webhook has no authenticated Supabase session at all (Stripe calls it server-to-server) — trust comes entirely from **signature verification** (`stripe.webhooks.constructEvent`), which is mandatory and non-negotiable. Without it, the endpoint would accept arbitrary POSTed JSON claiming to be a successful payment for any amount. Every RPC this handler calls (`claim_inventory_for_payment_intent`, `confirm_order_paid`, `release_inventory_and_fail_order`, `mark_order_payment_failed`) is `SECURITY DEFINER`, callable only via the service-role client — this is a deliberate, narrow exception to the normal per-request auth pattern every other action in this project uses, justified specifically by the webhook having no user session to authenticate with.

## GBP — Single Currency, No Exchange Rates

VintAI charges exclusively in GBP. `lib/currency.ts` is the one place currency logic lives:
- `STRIPE_CURRENCY` (`'gbp'`) — passed directly to Stripe.
- `formatPrice()` — locale-correct display formatting (`Intl.NumberFormat('en-GB', ...)`), used everywhere a price is shown.
- `toStripeAmount()` — converts a GBP pounds amount to the integer pence Stripe's API expects.

This was migrated from an earlier USD setup; the amount-conversion math itself didn't need to change (pence-per-pound is the same ratio as cents-per-dollar), only the currency label and where the logic lives. Do not reintroduce a hardcoded `$`/`£` string or an inline `* 100` anywhere — always go through this module. There is no multi-currency support and none should be added incidentally.

## GMV Is Derived, Never Stored

A supplier's GMV is computed on demand (`get_supplier_monthly_gmv()`), summing `orders.total_price` for a given month, scoped to that supplier via the `listings` join, for orders in a qualifying status. There is no GMV counter stored anywhere on `users` or any other row that could drift out of sync with reality.

**Qualifying statuses: `Paid`, `Shipped`, `Completed`.** This required an explicit adaptation during implementation: an earlier spec assumed a `Cancelled` order status existed and should be excluded from GMV. No such status exists (see `orders.md`) — `Payment Failed` is the real equivalent and is correctly excluded. `Completed` was *also* included, deliberately, even though the original spec didn't mention it by name — excluding it would mean a fully successful, fully paid, fully shipped, buyer-confirmed order stops counting toward GMV the instant it actually finishes successfully, which contradicts the entire point of counting Paid and Shipped orders in the first place.

The RPC is `SECURITY INVOKER` (see `authorization.md`) and takes no supplier-ID parameter — it always resolves "the calling supplier" via `auth.uid()`, so there's no parameter to misuse to query someone else's figures.