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

## Supplier Name and Live Status (partly resolved)

Public listing reads now include the supplier's public `display_name` (`PublicListing.supplier_display_name`, embedded in `getPublishedListings`/`getPublishedListingById` and returned by `search_listings()`); there is still **no separate business-name field**, so nothing beyond `display_name` should be shown as "Sold by". Listing cards and the listing detail page still have **no connection to whether that supplier is currently live**: a "Live now" badge there would need a genuine query change, not a styling change.

Supplier-level discovery lives in the public supplier directory (`/suppliers`, `/suppliers/[id]`, `src/features/suppliers`): `search_suppliers()` (migration `20261017120000_supplier_directory.sql`) returns only id, `display_name` and `avatar_url` of Verified, active suppliers, and live/upcoming status comes from `fetchSupplierSessionStatuses()` using `deriveBuyerAvailability()`. A profile's "View all" opens `/listings?supplier=<id>`, the `p_supplier_id` filter of `search_listings()`, which composes with the query, category, grade, price, stock and sort parameters.

## Supplier Directory Previews

- `/suppliers` shows up to 4 of each supplier's newest public listings (Published/OutOfStock), with View all listings → `/listings?supplier=<id>&sort=newest` (the profile's own View All). `getSupplierListingPreviews()` reads every supplier in one request (per 100 suppliers): `users` with `listings!supplier_id(...)` embedded, filtered to public statuses, ordered `created_at desc, id desc` and limited to 4 per supplier by PostgREST (`listings.limit=4`), so only card fields and at most 4 rows per supplier are read. Covers and "Live now" flags are one lookup each for all previews. No migration. A supplier with no public listings shows no preview block.

## Curated Brands

- **Registry** — `src/features/listings/data/curated-brands.ts`: slug (the `/listings?brand=` value), canonical name, aliases, optional logo (a file under `public/brands/`, never a remote URL) and an `active` flag. Adding a brand is one entry (plus its logo file); the carousel, the form selector and the filter all read the registry.
- **Matching** — done in the database, so the carousel and the filter can't disagree. A listing belongs to a brand when its stored `search_brand_compact` (`search_normalize(brand)` without spaces) equals the brand's name or one of its aliases normalized the same way. Case, apostrophes, spacing and punctuation are handled by normalization ("Levi's", "Levis", "LEVI’S"); aliases are for other names ("Levi Strauss & Co.", "Carhartt WIP", "Polo Ralph Lauren"). Exact match only: "Mixed", "Nike / Adidas", "Levi's style", blank and "-" belong to no brand. Migration `20261019120000_curated_brand_discovery.sql` adds `search_listings(..., p_brands)` and `curated_brand_availability(p_brands)`; `supabase/verification/curated_brands.sql` checks both.
- **Homepage carousel / Brand chip** — `getAvailableCuratedBrands()`: one RPC returning which names have at least one Published/OutOfStock listing; only names come back. A brand appears or disappears with its public listings; Draft and Archived never count.
- **`/listings?brand=<slug>`** — combines with the query, every other filter, sort and pagination. Ordinary keyword search is unchanged (`?q=levis` still uses search's own brand recognition).
- **Listing form** — `ListingBrandField` posts `brand_choice` (a curated slug, `mixed`, `unbranded`, `other`, or `keep` when editing) and `brand_other`; `resolveBrandInput()` turns it into the single stored `brand` text: the canonical name, `Mixed`, `Unbranded`, or the typed brand (trimmed, whitespace collapsed, otherwise as typed). Editing a listing whose stored brand isn't exactly one of those choices starts on "Keep current", which leaves the column untouched. A request without `brand_choice` still takes the plain `brand` field. Existing brand values are never rewritten.

## Listing Discovery and Similar Listings

- **Live page (`/live`) "Browse Listings"** — `getLivePageListings()` is one bounded `search_listings()` browse (no query, `relevance` order, 6 cards), shown whether or not any session is live or scheduled, with a View All to `/listings` (same order, so the preview is its first cards). Covers are fetched only for those cards. A failed query shows an error message, never the empty-catalogue state.
- **Listing page "More from {supplier}"** — `getPublishedListingWithSupplier()` is the same public read as `getPublishedListingById()` plus the supplier id (kept off `PublicListing`). `getMoreFromSupplier()` runs `search_listings(p_supplier_id => …)` for 5 rows, drops the current listing and keeps 4. View All is `/listings?supplier=<id>`.
- **Listing page "Similar items"** — `public.similar_listings(p_listing_id, p_limit, p_offset)` (migration `20261018120000_similar_listings.sql`, called through `getSimilarListings()`). Plain text and metadata similarity over the stored `search_document`: same category, shared garment-type words in the title, shared other title words, shared description words, then small boosts for the same brand and grade and a small penalty for out of stock. A candidate needs a real signal (same non-"Others" category, a shared garment word, two shared title words, or one title word plus two description words), so brand alone never qualifies and short or empty results are preferred to weak ones. Supplier diversity: each further listing from one supplier loses 0.5, and the reference's own supplier loses another 0.75. Public eligibility (Published/OutOfStock) is hard-coded for the reference and the candidates; a non-public or missing reference returns `reference: null`. The scoring is documented in the migration's header comment. `supabase/verification/similar_listings.sql` checks it.
- **`/listings?similar_to=<listingId>`** — the similar items View All. Similarity mode ranks with the same function and paginates like search (24 per page). It never falls back to keyword search: a malformed, missing or non-public id shows "This listing isn't available". It is one fixed ranking, so `q`, filters and sort in the same URL are ignored, with a note linking to that search instead. Searching from the box leaves the mode.
- Both sections are hidden when empty or when their query fails; neither pads with unrelated listings.
- **Performance** — `similar_listings()` scores only candidates in the same category or sharing at least one keyword (a tsquery pre-filter), but under RLS for `anon` / `authenticated` that pre-filter is evaluated per row rather than through the GIN index (see the search migration's note on leakproof operators), so cost grows with the number of public listings: about 9 ms at ~800, ~45 ms at ~4,000 and ~180 ms (p95 up to ~270 ms at limit 24) at ~16,000 public listings, measured locally. If the catalogue grows past roughly 10k public listings, precompute the keyword arrays into a stored column, cap the candidate set, or move eligibility into a SECURITY DEFINER wrapper so the GIN index can be used.

There is also a discovered, pre-existing inconsistency between two public queries: `getPublishedListings()` includes both `Published` and `OutOfStock` listings, but `getPublishedListingCovers()` only returns cover photos for `status = 'Published'` — meaning an out-of-stock listing's cover photo silently fails to load even if one genuinely exists. This predates any UI migration work and has not been fixed; it's a real query bug worth addressing on its own.