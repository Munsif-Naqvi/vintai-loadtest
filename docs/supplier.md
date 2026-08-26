# Supplier

Supplier-facing capabilities and responsibilities. This is a role-oriented summary — see `listings.md`, `live-sessions.md`, `presentations.md`, `grading.md`, `orders.md`, and `payments.md` for the full mechanics behind each capability.

## Verification Gates Almost Everything

A supplier account starts `Pending` verification at signup and can browse their own dashboard immediately, but **cannot publish a listing or go live until `Verified`** (see `authorization.md`). This is enforced server-side in the relevant actions/RPCs, not just hidden in the UI.

## Listings

Create, edit, publish, archive, and restore listings (see `listings.md`). Only `A`/`B` declared grades exist. Price is GBP per bale. A supplier manages their own listing media (photos, one designated cover) independently of the listing's other fields.

## Going Live

Requires `Verified` status **and** at least one currently `Published` listing (see `live-sessions.md`) — both direct "go live now" and starting a previously `Scheduled` session share this same gate. Once live, a session runs for at most 60 minutes from the moment it actually started (`started_at`, never the originally scheduled time), enforced both by a background sweep and inline checks — a supplier cannot present or start grading past that deadline even if their own UI hasn't yet reflected the session ending.

A supplier may optionally pre-select which listings they intend to show as "Upcoming" for viewers — this is a convenience for viewers, never a restriction on what the supplier can actually present (see `live-sessions.md`).

## Presenting and Grading

`present_listing()` is the single action for both starting to show something and switching to something else — ending the previous presentation is an automatic side effect, not a separate step (see `presentations.md`). A supplier can present the same listing more than once in a session; each time creates an independent presentation and, if used, an independent grading job (see `grading.md`).

Grading is optional per presentation. When run, the AI observes the item's condition and grade independently — it is never told the listing's declared grade — and the application itself decides whether that observation counts as a `Match`, `Mismatch`, or `Uncertain` against what the supplier declared.

## Orders and Fulfillment

A supplier's own order queue shows orders across all their listings (reached via the `listings` join, since orders have no direct `supplier_id` — see `domain-model.md`). Once an order is `Paid`, the supplier's role is to mark it **`Shipped`** (not "Fulfilled" — that terminology was retired project-wide) once the item has actually been sent. The supplier does not have a "mark as completed" action — that step belongs to the reseller confirming receipt (see `orders.md`).

## Dashboard / GMV

A verified supplier can see their own current-month GMV, computed live from their orders (`Paid`/`Shipped`/`Completed`) — never a stored figure, always current as of the moment it's viewed (see `payments.md`).

## What a Supplier Cannot Do

Switch to being a reseller (roles are permanent), see another supplier's orders/GMV/listings, publish or go live while unverified, or present past a session's 60-minute cap even with an unrefreshed UI still showing it as active.