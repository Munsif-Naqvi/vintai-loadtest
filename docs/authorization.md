# Authorization

Roles, supplier verification, and the two RLS/RPC patterns this project uses consistently. The core principle, repeated deliberately throughout the codebase: **navigation and UI visibility are never the security boundary.** Every access decision that matters is enforced server-side or database-side, independent of what the UI happens to show or hide.

## Roles

Exactly two: `supplier`, `reseller`. Fixed permanently at signup (see `authentication.md`). There is no admin role actively used in application code, despite the original `users` table schema having accommodated one (`role in ('user', 'admin')`) — see the domain-model doc's flagged inconsistency. Do not build features assuming a working admin role exists without first verifying it against the live schema.

## Supplier Verification

`supplier_verification_status`: `NotApplied → Pending → Verified` (or `→ Rejected`). Only a `Verified` supplier can:
- Create or publish a listing.
- Go live (both the direct "go live now" path and starting a previously scheduled session require this — see `live-sessions.md`).

A supplier's own verification status is visible to them but never used to selectively hide navigation as the actual gate — the underlying Server Actions/RPCs re-check it themselves.

## The Two RLS/RPC Patterns

**1. `SECURITY DEFINER` RPC — for atomic transitions or logic RLS can't express alone.**
Used for: order status transitions (`ship_order`, `complete_order`), `present_listing()`, live-session expiry (`expire_overdue_live_sessions`), grading-job media capture. The function itself checks ownership/eligibility internally (often via `auth.uid()` against a joined table), and the actual state change is a single atomic conditional `UPDATE` — never a separate read, decide, then write. This is what makes these RPCs safe under concurrency: two simultaneous calls can't both "win," and a call against an already-transitioned row simply matches zero rows rather than corrupting anything.

**2. Plain RLS-backed access — where RLS alone already correctly scopes the operation.**
Used for: most `_select_*` policies, GMV aggregation (`get_supplier_monthly_gmv`, deliberately `SECURITY INVOKER` — it has *zero* elevated privilege; if RLS would hide a row from the calling supplier, the function can't see it either), `presentations`' own simple insert/update. Prefer this pattern when the operation is a plain read or a single-row write with no multi-step transition involved — it's the simpler, more auditable option, and several RPCs in this codebase were deliberately kept as plain RLS rather than promoted to `SECURITY DEFINER` for exactly this reason.

**Never weaken an existing RLS policy to make a new feature convenient.** If a feature seems to require loosening RLS, that's a signal to reconsider the RPC/query design, not the policy.

## Ownership Patterns Worth Knowing

- **Orders → supplier**: no direct column; always via `EXISTS (SELECT 1 FROM listings WHERE listings.id = orders.listing_id AND listings.supplier_id = auth.uid())`. Every supplier-facing order RLS policy and RPC uses this exact join.
- **Orders → reseller**: direct, `orders.buyer_id = auth.uid()`.
- **A supplier can only pre-select their own Published/OutOfStock listings** into a live session's "upcoming" set — enforced by the `live_session_selected_listings` insert policy checking both the session's ownership and the listing's ownership/status together.
- **A malicious caller naming another user's ID in an RPC parameter is often harmless by design**, not just blocked: several RPCs (e.g. the live-session expiry sweep) are deliberately granted broadly because their own `WHERE` clause can only ever act on a row that was *already* eligible for that exact transition — naming someone else's ID doesn't let you do anything you couldn't otherwise cause to happen anyway. This is a real, considered design choice, not an oversight — but don't assume it generalizes to every RPC; check each one's own logic.
- **Unauthorized access collapses to "not found," not "forbidden."** Order and grading-job lookups that fail an ownership check return the same `null`/404 outcome as a genuinely nonexistent row — the system never confirms to an unauthorized caller that something exists.

## GMV Authorization, Specifically

`get_supplier_monthly_gmv()` takes **no supplier-ID parameter at all** — it always resolves "the calling supplier" via `auth.uid()` internally. This is a stronger guarantee than an ownership check on a passed-in ID: there is no parameter to misuse to even attempt querying someone else's GMV.