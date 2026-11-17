# Payments

Stripe architecture, the manual-capture flow, GBP handling, and how payment interacts with inventory. This is the most audited, most carefully-hardened part of the codebase — read the actual webhook handler (`app/api/stripe/webhook/route.ts`) before changing anything here, not just this document.

## Why Manual Capture

`initiatePurchase()` creates the PaymentIntent with `capture_method: 'manual'` — the card is *authorized* (funds held) but not yet charged. This exists specifically to let inventory availability gate whether the charge actually happens at all: funds are only captured **after** this specific order has successfully claimed real inventory, not merely after the buyer's card checks out. This is what prevents ever charging someone for an item that turned out to be sold out by a faster buyer.

## The Full Sequence

1. **Checkout** — `initiatePurchase()` creates the manual-capture PaymentIntent and a `Pending` order row. No inventory has moved yet.
2. **Authorization succeeds** — Stripe fires `payment_intent.amount_capturable_updated`. This is a **webhook-driven event**, not something the checkout page itself waits on or triggers directly.
3. **Inventory claim** — the webhook calls `claim_inventory_for_payment_intent()`, an atomic RPC. This is the actual moment `available_quantity` is decremented — not at checkout-form submission, not at PaymentIntent creation. For a Pending order the outcome is `claimed`, `insufficient_inventory`, or `already_claimed` when this order already holds its stock (see "Duplicate Deliveries and Crash Recovery").
4. **On `claimed`** — the webhook calls `stripe.paymentIntents.capture()` (actually charging the card), then `confirm_order_paid()` to move the order to `Paid`.
5. **On `insufficient_inventory`** (lost the race to a faster buyer) — the webhook **cancels** the PaymentIntent (releasing the hold; the buyer is never charged), and the claim RPC itself transitions the order to `Payment Failed`. The order row is **never deleted** — it remains a complete, auditable record of a purchase attempt that didn't succeed, exactly like any other `Payment Failed` order.
6. **`payment_intent.payment_failed`** maps to `mark_order_payment_failed()`, which fails a Pending order **only if it hasn't claimed inventory** (`orders.inventory_claimed_at` is null). Once an order has claimed, the capture path owns its outcome. **`payment_intent.canceled`** calls the same RPC first. If that changes nothing, it calls `release_inventory_and_fail_order()`, which only acts on a Pending order that *has* claimed: a cancelled PaymentIntent can never be captured, so the claimed stock goes back. Each RPC is a no-op for any other state, so our own `cancel()` calls echoing back as `canceled` events are harmless.

## Decline Then Retry on the Same PaymentIntent

A declined attempt doesn't end a PaymentIntent on its own. It goes back to `requires_payment_method`, and Stripe allows confirming it again with another card; Stripe's PaymentSheet on mobile offers that retry in the sheet by default. **VintAI treats a decline as the end of that checkout**, whatever order Stripe's events arrive in:

1. **The decline is processed** (`payment_intent.payment_failed`). `mark_order_payment_failed()` moves the order `Pending → Payment Failed`, and the webhook **cancels the PaymentIntent**. Stripe documents that after a cancel "any operations on the PaymentIntent fail with an error", so a retry in the sheet is refused by Stripe and no new hold is placed. The cancel is best-effort; if it fails, step 3 still catches a later authorization.
2. **A retry authorizes before the decline is processed** (out of order). On `payment_intent.amount_capturable_updated`, before anything is claimed, the webhook asks Stripe for the PaymentIntent's charges (`charges.list({ payment_intent })`). A declined card always leaves a `failed` charge, and the event's `last_payment_error` covers failures that create no charge, such as failed authentication. If either shows an earlier failed attempt, the webhook calls `mark_order_payment_failed()` and cancels the PaymentIntent, which releases the retry's hold. No stock is claimed and nothing is captured. If Stripe can't be asked, the webhook answers 500 and claims nothing; Stripe redelivers.
3. **A retry authorizes after the order already failed.** `claim_inventory_for_payment_intent()` returns `not_pending`. The webhook retrieves the PaymentIntent and, if it's `requires_capture`, cancels it to release the hold. Any other state (`succeeded` or `canceled`) means a duplicate delivery for an order that's already settled, so nothing is done.
4. The buyer sees `Payment Failed`, which matches the money: nothing captured, no hold left. A late `payment_failed` for an order that's already failed is a no-op and doesn't cancel again.

Terminal orders are never revived and no status is added (there's no `Cancelled`, see `orders.md`). To try again, the buyer starts a new checkout, which creates a new order and a new PaymentIntent.

**Resuming never hands out a failed PaymentIntent.** The web resume page (`/checkout/[orderId]`) and the mobile route (`GET /api/mobile/orders/:id/payment`) share `getResumablePayment()`. It returns a client secret only for the buyer's own Pending order, and only when the PaymentIntent has had no failed attempt: `latest_charge` and `last_payment_error` are both null. This check reads Stripe directly, so it holds even before the decline's webhook has been processed. Once the order is `Payment Failed`, Stripe isn't consulted at all. The buyer starts a new checkout: a new order and a new PaymentIntent.

The web checkout form (`checkout-form.tsx`) doesn't offer the doomed retry. If `confirmPayment()` fails because of a real payment attempt (`card_error`, or any error that carries a `last_payment_error`, such as failed 3DS), the form is replaced with the decline message. It then polls for the final `Payment Failed` status. Errors that involve no payment attempt (for example an incomplete card number or a network error) leave the form open to try again, since no `payment_failed` is sent for those. The mobile client should do the same; the server enforces it regardless (steps 1–3).

Event order is not guaranteed. The retry's `amount_capturable_updated` can be processed **before** the decline's `payment_failed`, or the two can run at the same time:

- `claim_inventory_for_payment_intent()` locks the order row (`FOR UPDATE`) and stamps `inventory_claimed_at` in the same transaction that decrements stock.
- `mark_order_payment_failed()` requires `inventory_claimed_at is null`.

The row lock serializes the two calls, so whichever runs second sees what the first committed:

- **Claim first:** a late `payment_failed` is a no-op. Capture and `confirm_order_paid()` mark the order Paid, even when `payment_failed` lands between the claim and the confirm.
- **`payment_failed` first:** the order fails and the PaymentIntent is cancelled (step 1). A later authorization finds the earlier failed attempt and claims nothing (steps 2–3).

The one case the earlier-attempt check can't see is a failure that left neither a failed charge nor a `last_payment_error` by the time the retry's authorization arrives. Stripe clears `last_payment_error` if a PaymentIntent is updated, and this app never updates one. In that case the order is claimed and Paid as a normal purchase, and the late `payment_failed` is a no-op.

Either way, the order's status matches what happened to the money.

Pending orders claimed before migration `20261030120000_payment_failed_after_claim.sql` have a null `inventory_claimed_at`. Only orders left Pending by an ambiguous capture fall into this group, and they still need manual reconciliation, as they did before.

## Handling Genuine Ambiguity — Do Not Assume Success or Failure

If the `capture()` call itself throws, that does **not** necessarily mean the charge failed — a network/timeout error can occur after Stripe has already processed the request successfully. The handler does not guess in either direction: it calls `reconcileAmbiguousCapture()`, which retrieves the PaymentIntent's **authoritative state directly from Stripe** and only then decides what to do. If that state is still ambiguous, the handler takes **no destructive action at all** rather than risk marking a genuinely-paid order as failed (or vice versa). It answers 500 so Stripe redelivers, and the redelivery resumes safely (see "Duplicate Deliveries and Crash Recovery"). This exact pattern — verify against the source of truth before acting on an error you can't fully interpret — should be the model for any future payment-adjacent error handling here.

## Duplicate Deliveries and Crash Recovery

Stripe delivers each event at least once. PostgreSQL and Stripe can't share a transaction, so a delivery can stop between steps: after the claim, during capture, or after capture but before `confirm_order_paid()`. The design makes every redelivery safe and uses Stripe's own redelivery to finish the job.

**The claim is idempotent per order.** `orders.inventory_claimed_at` is the authoritative marker. It's stamped in the same transaction that decrements stock, after the order row is locked (`FOR UPDATE`). `claim_inventory_for_payment_intent()` returns:

| Outcome | When | Stock |
|---|---|---|
| `claimed` | Pending, not yet claimed, enough stock | decremented once; `inventory_claimed_at` set |
| `already_claimed` | Pending, already claimed | unchanged |
| `already_paid` | Paid | unchanged |
| `not_pending` | Payment Failed, Shipped, Completed | unchanged |
| `insufficient_inventory` | Pending, not claimed, not enough stock | unchanged; order becomes Payment Failed |
| `not_found` | no order for the PaymentIntent | unchanged |

Two concurrent deliveries are serialized by the row lock; the second gets `already_claimed`. Migration `20261108120000_claim_inventory_already_claimed.sql` added `already_claimed`; before it, a repeated delivery for a claimed, still-Pending order decremented stock again.

**Capture resumes from Stripe's state.** On `already_claimed` the webhook retrieves the PaymentIntent (`recoverClaimedPayment`):
- `succeeded`: capture already happened; it confirms the order as Paid.
- `requires_capture`: it captures with the **same idempotency key** as the first attempt (`capture_<PaymentIntent id>`), so Stripe treats it as the same request and can never capture twice. Then it confirms.
- `canceled`: the capture can never happen (definitive failure). `release_inventory_and_fail_order()` returns the stock and fails the order. It only acts on a Pending order that holds stock, so stock comes back exactly once.
- anything else: it does nothing yet.

**Unsettled means 500.** When a capture fails, the webhook retrieves the PaymentIntent before deciding (`reconcileAmbiguousCapture`): `succeeded` confirms, `canceled` releases. Anything else is not settled yet, along with a failed Stripe retrieve or a failed database call. In all those cases the webhook answers **500**, so Stripe redelivers (it retries for up to 3 days), and the next delivery takes the `already_claimed` path. A timeout is never treated as a failed capture, and stock is never released while the outcome is unknown.

How each crash point recovers:

| Process stops… | Stripe sees | Next delivery |
|---|---|---|
| after the claim, before capture | no 2xx, so it redelivers | `already_claimed` → `requires_capture` → capture (same key) → Paid |
| during capture (outcome unknown) | 500 or no response | `already_claimed` → reads the real state → Paid, or released if canceled |
| after capture, before `confirm_order_paid()` | no 2xx (or 500 if the confirm failed) | `already_claimed` → `succeeded` → Paid, no second capture |

If redelivery is exhausted, the authorization expires after about 7 days. Stripe then sends `payment_intent.canceled`, which releases a claimed order's stock and marks it Payment Failed.

**Deploy order:** apply `20261108120000_claim_inventory_already_claimed.sql` (which needs `20261030120000_payment_failed_after_claim.sql`) **before** deploying the webhook that answers 500 for unsettled payments. Against the old claim function, each redelivery would claim stock again.

## Troubleshooting: Order Stuck in `Pending`

**Symptom:** Stripe shows the event (for example `payment_intent.payment_failed` on the PaymentIntent's page), but the order stays `Pending` indefinitely, and the server log shows no request to `/api/stripe/webhook`.

**Check delivery first, not the code.** Only verified webhooks move an order out of `Pending`. If the event never reaches the app, nothing changes. A declined PaymentIntent (`requires_payment_method`) never expires, so the order stays `Pending` permanently.

This happened during testing in October 2026, and finding it took hours. `stripe listen` was run without `--api-key`, so the CLI forwarded events from the account it was logged into (`stripe login`), which was **a different Stripe account** from the one `STRIPE_SECRET_KEY` belongs to. Checkout created PaymentIntents in one account while the listener watched another, so no event ever arrived.

### Local development (Stripe CLI)

- Run the listener against the **same account as `STRIPE_SECRET_KEY`**. Either:
  - `stripe login` into that account, or
  - pass the key from your environment, never typed into a command or committed:

    ```bash
    stripe listen --api-key "$STRIPE_SECRET_KEY" --forward-to localhost:3000/api/stripe/webhook
    ```
- `STRIPE_WEBHOOK_SECRET` in `.env.local` must be the `whsec_…` printed by `stripe listen`, not a Dashboard endpoint's secret. Restart `next dev` after changing it.
- **Sanity check:** after a checkout, the `listen` window should print a line like `payment_intent.payment_failed [evt_…]` followed by `--> 200`. If it prints nothing, the listener is on the wrong account.

### Production / live mode

- Live mode has its own API keys, webhook endpoints and signing secrets. A test-mode endpoint or `stripe listen` session never receives live events.
- In the Dashboard, **in live mode**, add an endpoint pointing at the production URL's `/api/stripe/webhook`, subscribed to:
  - `payment_intent.amount_capturable_updated`
  - `payment_intent.payment_failed`
  - `payment_intent.canceled`
- Set all three env vars in the production host from the **same account and mode**:
  - `STRIPE_SECRET_KEY` (`sk_live_…`)
  - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (`pk_live_…`)
  - `STRIPE_WEBHOOK_SECRET` (that live endpoint's `whsec_…`)
- **Reachability check:** `curl -i -X POST https://<app>/api/stripe/webhook` should return `400 {"error":"Missing signature."}`.
  - `500 Webhook not configured.`: the secret env var is missing.
  - `401` or a login page: hosting protection is blocking Stripe, for example Vercel Deployment Protection.
  - `404`: wrong URL.

### Reading the event's delivery attempts (Dashboard → the event → below the JSON)

| Shows | Cause |
|---|---|
| No attempts | No endpoint in this account and mode is subscribed to the event, or the CLI listener is on another account |
| 400 `Invalid signature.` | `STRIPE_WEBHOOK_SECRET` doesn't match the endpoint's (or `stripe listen`'s) signing secret |
| 500 | Missing env var, or an RPC failed (check the server log) |
| 200 but still `Pending` | The app at that URL is connected to a different Supabase project |

### Recovering orders whose events were missed

Events delivered nowhere aren't replayed to a listener started later. Use the Dashboard's **Resend** on the event once a working endpoint exists. Or, after confirming in Stripe that the PaymentIntent is `requires_payment_method` (declined, not "Uncaptured" or "Succeeded"), run the same guarded RPC the webhook uses in the Supabase SQL editor:

```sql
select * from mark_order_payment_failed('pi_...');
```

It only fails a `Pending` order that hasn't claimed inventory, and it's a no-op otherwise.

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