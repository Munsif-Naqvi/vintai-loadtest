# Listings

Listing lifecycle, inventory behavior, grades, media, and supplier workflows.

## Lifecycle

```
Draft → Published ⇄ OutOfStock → Archived
```

- **Draft**: created but not publicly visible. Only the owning, verified supplier can see or edit it.
- **Published**: publicly visible on the marketplace and presentable during a live session.
- **OutOfStock**: also publicly visible (a deliberate product decision — a sold-out listing stays visible with a status indicator rather than disappearing) and still presentable. Automatically entered when `available_quantity` reaches 0, automatically exited (back to `Published`) if quantity is raised above 0 again — both directions happen as a side effect of the relevant action (an order claiming inventory, or a supplier editing quantity), not a separate manual toggle.
- **Archived**: removed from public visibility. A supplier can restore an archived listing back to `Draft`.

Only a **`Verified`** supplier can publish a listing at all (see `authorization.md`).

## Grade

`declared_grade` is **`'A' | 'B'` only** — enforced by Zod validation and the TypeScript domain type, not (currently) a database enum (see `domain-model.md`'s note on the `listing_grade` enum that's referenced but never created). Any design reference showing C/D grades reflects an outdated wireframe, not the actual domain — adapt the design, never the domain.

## Pricing

`price` is GBP, `numeric(12,2)`, **per bale** — not per individual item. `pieces_per_bale` is a separate, informational field describing lot size; it does not factor into the stored price at all. Always format via the centralized `formatPrice()` (`lib/currency.ts`) — never a hardcoded `£` or ad-hoc string concatenation.

## Inventory

`available_quantity` is decremented atomically at the moment payment succeeds (see `orders.md`/`payments.md` — this is inventory-claiming, not a cart reservation). There is no "hold" or "reserve" concept anywhere in the domain: an item is either purchasable (has stock) or it isn't, and stock only actually decreases on a genuinely successful payment.

## Media

Managed via `listing_media`, keyed to a listing, with at most one `is_cover = true` row per listing (a DB-level partial-unique-index constraint, not application-enforced). No ownership column of its own — every mutation path verifies listing ownership first, via the existing supplier listing queries, before touching media.

**Do not change Storage paths, upload behavior, or media RLS during a UI-only change.** Layout, sizing, thumbnail presentation, and loading states are all fair game for a visual migration; the underlying storage architecture is not.

## Supplier Workflows

- Create (Draft) → edit → publish → optionally archive/restore.
- Upload/manage media separately from the listing's own fields.
- A listing can be presented live (see `presentations.md`) independent of whether it's ever actually purchased that way — purchases can happen directly off the marketplace/listing-detail page too, with no live session involved at all.

## A Known Data Gap (surfaced during UI migration, not yet resolved)

The public-facing listings query (`getPublishedListings`/`PublicListing` type) has **no join to the owning supplier's business name or display name**, and **no connection to whether that supplier is currently live**. A wireframe reference that shows "Sold by [Supplier Name]" or a "Live now" badge on a listing card/detail page reflects intended future functionality, not something the current data layer already supports. Adding either would require a genuine query/join change, not just a styling change — treat it as a real feature decision, not a UI detail.

There is also a discovered, pre-existing inconsistency between two public queries: `getPublishedListings()` includes both `Published` and `OutOfStock` listings, but `getPublishedListingCovers()` only returns cover photos for `status = 'Published'` — meaning an out-of-stock listing's cover photo silently fails to load even if one genuinely exists. This predates any UI migration work and has not been fixed; it's a real query bug worth addressing on its own.