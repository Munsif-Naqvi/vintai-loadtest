# Reseller

Reseller-facing marketplace, discovery, and purchasing. This is a role-oriented summary — see `listings.md`, `live-sessions.md`, `orders.md`, and `payments.md` for the full mechanics.

## No Verification Required

Unlike suppliers, a reseller account has no verification gate — `supplier_verification_status` stays `NotApplied` for a reseller and is not meaningful for them at all. A reseller can browse and buy immediately after signing up.

## Discovery

Two independent ways to find items, not one funnel into the other:
- **The marketplace** (published/out-of-stock listings, browsable and purchasable directly) — a listing does not need to ever be shown live to be discoverable or buyable here.
- **Live sessions** — watching a supplier's broadcast, seeing whichever listing is currently presented (and, optionally, the supplier's own curated "Upcoming" list), with live AI grading results shown when the supplier runs one.

## Purchasing — Buy Now Only

No cart, no reservation, no queue (see `orders.md`). Clicking Buy Now goes straight to checkout for that one listing. Country must be selected before phone entry; the shipping address entered at checkout becomes a permanent snapshot on the resulting order — it is not tied to or synced with the reseller's profile, and later profile changes never retroactively alter a past order.

Inventory is only actually claimed once payment is genuinely authorized and confirmed server-side (see `payments.md`) — a reseller can lose a race to a faster buyer even after submitting checkout; in that case their card is never charged and the resulting order shows `Payment Failed`, not silently disappearing.

## Order Lifecycle, From a Reseller's Side

`Pending → Paid → Shipped → Completed`. The reseller's own action in this lifecycle is **confirming receipt** ("Mark as Received"), which moves a `Shipped` order to `Completed` — this is the reseller's counterpart to the supplier marking an order `Shipped`. There is no cancellation action available to a reseller after checkout; `Payment Failed` only ever results from the payment itself not succeeding, never from a reseller-initiated cancel.

## Live Viewing

Watching a live session does not require being signed in as a reseller to *watch* — but Buy Now during a live presentation still goes through the same checkout flow as buying from the marketplace directly. Viewer presence (the live viewer count) is anonymous and ephemeral — it is not tied to a reseller's account or purchase history in any way (see `live-sessions.md`).

## What a Reseller Cannot Do

Switch to being a supplier (roles are permanent), see another reseller's orders, reserve or queue for an item, or see a supplier's own dashboard/GMV/listing-management tools.