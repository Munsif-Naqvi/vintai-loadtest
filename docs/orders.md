# Orders

The Buy Now purchase flow, order lifecycle, and the rules that keep a completed order a trustworthy historical record.

## Purchase Model — No Cart, No Reservation

VintAI has exactly one purchase mechanism: **Buy Now**, a single-click flow straight from a listing to checkout. There is no cart, no "add to bag," no reservation/hold on inventory while someone is mid-checkout, and no purchase queue of any kind (an earlier wireframe suggested something queue-like; this was explicitly rejected — see `live-sessions.md`). Inventory is claimed atomically at the moment payment actually succeeds, not when checkout begins.

## Order Belongs to a Listing, Not a Presentation

See `domain-model.md` and `presentations.md`. A reseller can buy a listing whether or not it's currently (or ever was) being presented live. Do not introduce a `presentation_id` on orders or otherwise make purchasing depend on an active presentation existing.

## Lifecycle

```
Pending → Paid → Shipped → Completed
Pending → Payment Failed   (terminal)
```

An order only leaves `Pending` through a verified Stripe webhook. If one stays `Pending` after a payment attempt, the webhook didn't reach the app: see "Troubleshooting: Order Stuck in `Pending`" in `payments.md`.

**There is no `Cancelled` state.** An earlier planning document assumed one existed (for a "does this order count toward GMV" rule); the actual system's equivalent of that concept is `Payment Failed` — a payment attempt that never became a real transaction. Do not add a `Cancelled` status to make some other feature's assumptions true; adapt the other feature's logic to the real lifecycle instead (see `payments.md` for exactly this situation with GMV).

Every transition is an RPC using the atomic-conditional-`UPDATE` pattern (see `authorization.md`) — `ship_order()` (Paid → Shipped, supplier-initiated) and `complete_order()` (Shipped → Completed, reseller-initiated, "Mark as Received"). Each RPC's `WHERE` clause requires the exact expected prior status, so a duplicate or out-of-order call safely does nothing rather than corrupting the record.

## Immutable Snapshot — The Core Invariant

At the moment an order is created, it captures a **permanent, independent copy** of everything needed to fulfill and understand that specific transaction: `unit_price`, `total_price`, `listing_title`, and the complete shipping address (recipient name, phone in E.164, address lines, city, region, postal code, ISO country code) exactly as entered at checkout. **None of this is ever recomputed** from the listing's current price, the reseller's current profile, or anything else that could change later. If a supplier changes a listing's price tomorrow, every order already placed against it keeps showing what the buyer actually paid.

This is why order queries never join back to `listings` for price/title — the order row already has its own authoritative copy.

## Address Recognition Is Informational Only

Google's address-recognition check never blocks or delays checkout — it's purely a soft signal shown alongside the order. Stored as a genuine tri-state on `address_recognized`: `true` (recognized), `false` (checked, not recognized), or `null` (never checked / Google unavailable at the time). **`null` must never be treated as, or displayed as, `false`** — a check that didn't happen is not the same as a check that failed.

## Phone Numbers

Country must be selected before the phone field is meaningfully validated (the UI enforces this ordering deliberately). Validation is country-aware via `libphonenumber-js`, and the stored value is normalized to E.164 — never a raw, unnormalized string, and never validated with a generic regex.

The selected country supplies the calling code (shown beside the field), so the buyer never types it: `7911 123456`, `07911 123456` and `+44 7911 123456` all save as `+447911123456`. The number must belong to the selected country: a valid number from another country (e.g. `+92 300 1234567` with the UK selected) is rejected, by the checkout and by `shippingSchema` on the server. Matching is by calling code, so Jersey, Guernsey and Isle of Man numbers (`+44`) are accepted for the UK. No two supported countries share a calling code. The field deliberately has no explanatory text; the placeholder is a real mobile example in that country's local format (from `libphonenumber-js` example data).

The checkout validates while the buyer types:
- **Valid:** shown immediately, with a check mark and a success border. Colour alone isn't enough, and the focus outline is already green.
- **Invalid:** shown once the number is clearly wrong (another country's calling code, too long, or containing characters a phone number never has), when the buyer leaves the field, or after a one-second pause. It's never shown on the first keystroke.
- **After the first error:** the field checks on every keystroke, both ways.

Every failure shows one brief message, "This isn't a valid United Kingdom number." (with the selected country's name), with no reason and no example: the placeholder already shows the format. The server returns the same message (`getPhoneValidationErrorMessage` in `src/data/phone.ts`).

## Shipping Terminology

The order's shipping-progress column/status uses **`Shipped`**, not `Fulfilled` — this was a deliberate, full-stack rename (DB enum, RPCs, UI copy) partway through the project's history. Do not reintroduce "Fulfilled" anywhere; treat it as a retired term, even if it appears in older comments or historical documentation.

## What a UI-only Change Must Never Touch

The RPCs, the snapshot fields, the tri-state address-recognition semantics, and the atomic-conditional-update pattern are all business logic, not presentation. A visual migration of the orders pages should restyle how this data is shown, never change what's computed, stored, or how a transition is authorized.