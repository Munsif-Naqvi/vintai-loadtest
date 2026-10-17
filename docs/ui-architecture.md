# UI Architecture

The current state of the UI system, what's already migrated, the conventions established so far, and known domain-vs-design conflicts. This document exists specifically for whoever picks up the remaining UI implementation work — read it before writing any new UI code.

## Stack Specifics That Are Easy to Get Wrong

- **Tailwind v4**, CSS-based config (`@theme` in `globals.css`) — there is no `tailwind.config.ts`.
- Primitives are built on **`@base-ui/react`**, not Radix. Do not assume Radix-only conventions exist — `Button` was directly verified to have **no `asChild` implementation**; to style a `Link` as a button, use the component's own exported `buttonVariants(...)` class-generator directly on the `Link`, not a wrapping `<Button asChild>`.
- The `cn()` className helper lives at **`@/utils/utils`**, not the more commonly-assumed `@/lib/utils`.
- `--font-mono` is wired to a real loaded webfont (`var(--font-geist-mono)`, via `next/font` in the root layout). A previous, now-fixed bug had `--font-sans` circularly self-referencing instead of pointing to the equivalent `--font-geist-sans` — if font-related styles ever look wrong, check this wiring first before assuming a Tailwind/CSS issue.

## Design Tokens

The 2026-10 redesign: **white first, forest green to act, gold to mark value, red only for live.** The palette is applied to the shadcn-style tokens in `globals.css` (the comment block at the top lists every value):
- `--background`/`--card` are white; `--foreground` is ink `#13201A`; `--primary` is forest `#1E4D36` (primary actions: Buy now, Sign up, Search).
- `--brand-amber` is now the **gold** accent `#D4A43A`, also exposed as `gold` (`bg-gold`, `text-gold`). Gold text on white uses `--gold-ink` (`#8A6414`) for contrast; `--gold-muted` is its pale fill. Still kept apart from `--accent`, which shadcn uses as a quiet hover tint.
- `--live` (+ `-foreground`, `-muted`) is red for live badges and "Watch live" only. It is separate from `--destructive` on purpose: live and error are different meanings.
- `--well` (`#F3F3EF`, photo backgrounds) and `--linen` (`#F6F6F2`, tiles and bands) are quiet surfaces; `--primary-muted` is the forest tint.
- `--success`/`--warning`/`--info` (+ `-muted`) remain the status-pill pairs (saturated text on a pale fill); success and warning now use forest and gold-ink.
- `--sidebar*` tokens are the **dark surface** (hero, dark tiles). The header itself is white now.
- Fonts (root `layout.tsx`, `next/font`): Instrument Sans body (`--font-sans`), Bricolage Grotesque headings and prices (`--font-heading`; h1/h2 get it from `globals.css`, elsewhere use `font-heading`), Geist Mono for counts, per-piece prices and IDs.
- Dark-mode values remain a mechanically derived placeholder; nothing applies the `.dark` class.

## Component Boundaries — the Rule That Must Hold

```
components/ui/*        generic, feature-agnostic. Never imports a feature, a query, an
                        action, or Supabase. A primitive like StatusPill takes a `tone`
                        prop; it has no idea what "Paid" means.
components/layout/*     the app shell. May know the authenticated role and current
                        route — nothing else domain-specific.
features/*/components/  feature-owned. Maps domain state onto generic primitive props
                        (e.g. features/orders/components/order-status-pill.tsx maps
                        OrderStatus -> StatusPill tone). This is where "Paid means info/
                        blue" actually lives, verified against the approved design's own
                        CSS, not guessed.
```

One accepted, pre-existing exception: `features/listings/components/listing-detail.tsx` imports `BuyNowForm` from `features/orders/components/` — this predates the UI migration and is a genuine, unavoidable cross-feature dependency (buying is inherently an orders concern). It is one-directional; `orders` components never import from `listings`.

## Current Primitives (`components/ui/`)

`Button` (pill-shaped; variants `default` (forest, primary actions including Buy now), `outline`, `secondary`, `ghost`, `destructive`, `link`, `gold` (only on dark surfaces: hero, supplier band), `ink` (page-level secondary actions such as "View all"), `live` (anything that opens or starts a stream); sizes `default` 40px and `lg` 48px, the size for primary actions on phones. `buttonVariants()` runs its result through `cn()`, so a caller's `className` replaces conflicting base classes), `Input`, `Label`, `Card` (+ `CardHeader`/`CardTitle`/`CardDescription`/`CardContent`/`CardFooter`), `Badge`, `StatusPill`, `EmptyState`, `Skeleton`, `Field`. `AlertDialog` is used throughout (confirmations for Mark as Shipped / Mark as Received) but its own file contents have never been directly inspected in this project's history — it's used only via its public wrapper API, never modified.

## The Application Shell

`components/layout/app-shell.tsx` — a Server Component. It resolves the authenticated profile itself via the existing `getCurrentUserProfile()`; it does **not** implement its own role-determination logic, and relies entirely on the existing Proxy/`authorizeRoute()` having already guaranteed which route tree it's rendering inside (see `authorization.md`). Applied via three separate `layout.tsx` files — `app/supplier/layout.tsx`, `app/reseller/layout.tsx`, and `app/(marketplace)/layout.tsx` — each a trivial one-line wrapper; all real logic lives in the one shared component. These never run simultaneously; each only applies to its own route subtree, and none of them conflict with the root `app/layout.tsx` (which owns `<html>`/`<body>`/fonts) — Next.js layouts nest, they don't compete.

`(marketplace)` is a **route group** — invisible in the URL — so only `/` gets that layout (and its `fullBleedMain` for the signed-out hero). Every other route tree now wraps itself in `AppShell` through its own `layout.tsx` (listings, live discovery and watch, suppliers, checkout, settings, policies) or directly (sign-in, sign-up).

**Header and layout constants:** white, fixed height **56px below `lg`, 64px from `lg`**; the signed-out hero (`lg:min-h-[calc(100svh-64px)]`) and the sign-in/sign-up pages subtract exactly these numbers. The desktop link row appears from `lg`; below that, `MobileNavMenu` is a menu button at the right end of the header. The Live link's red dot is static decoration. Below `lg` the hero is only as tall as its content and the grading tile becomes a compact sideways card. On phones, listing detail and the watch page pin Buy Now to the bottom of the screen (`sticky bottom-0` inside the page component, so it never covers the footer); suppliers, who only get an explanation, aren't pinned.

Only two pieces of the shell are Client Components (`NavLinks`, for `usePathname()`-based active-state; `UserMenu`, for the dropdown's open/close state) — the shell itself stays server-rendered.

**A domain-vs-design conflict already resolved, not to be reintroduced:** an earlier wireframe's nav included a "switch role" control implying a reseller/supplier toggle. Roles are permanent (see `authorization.md`) — there is no such capability. This was replaced with a static, non-interactive role badge.

## What's Been Migrated So Far

- **Design foundation** (tokens, primitives) and the **application shell** — complete.
- **Reseller orders** (`/reseller/orders`, `/reseller/orders/[orderId]`) — complete, including loading/empty/error states via Next.js's own `loading.tsx`/`error.tsx` conventions, and the Mark as Received confirmation dialog (restyled only; underlying `completeOrder()` logic untouched).
- **Marketplace and listing detail** (`(marketplace)/page.tsx`, `(marketplace)/listings/[id]/page.tsx`) — complete, same `loading.tsx`/`error.tsx` pattern. `BuyNowForm` was restyled (presentation only, every branch condition unchanged).

**Not yet migrated**: supplier listings management, supplier live-session workspace (broadcast/present/grade), supplier orders, checkout. These still use the pre-migration plain styling.

## Known Data Gaps Surfaced During UI Work (do not fabricate around these)

- **No supplier business name** in the public listings or orders queries — only the supplier's public `display_name` (now included in public listing reads and shown in the supplier directory, `/suppliers`). A wireframe showing a separate business name reflects data that doesn't exist; don't invent it client-side.
- **Listing cards and live state** — now connected: `features/live-sessions/queries/get-live-listings.ts` finds listings that are the active presentation of a session whose video is up (`availability === 'live'`). Pages pass the resulting set to `ListingGrid` (`liveListingIds`) for the "Live now" flag; listing detail uses `getLiveSessionsByListing()` (one read) for both its "Watch live" banner and the flags on its related-listing cards. A failed read means "nothing live", never an error.
- **Card flags** — one per card, first match wins (`validation/listing-flag.ts`): Live now, Out of stock, Only 1 left, New. "New" uses `created_at` (within 7 days) because there is no `published_at`.
- **Brand discovery** — curated, not derived from free text: `features/listings/data/curated-brands.ts` lists the featured brands (slug, display name, aliases, optional local logo under `public/brands/`, active flag). The homepage "Shop by brand" carousel (`BrandCarousel`) and the `/listings` Brand chip show the active brands with at least one public listing (`getAvailableCuratedBrands()` → `curated_brand_availability()`), and link to `/listings?brand=<slug>`, an exact-match filter in `search_listings()` (`p_brands`). Brands without a logo file render as a text wordmark. See `listings.md` → Curated Brands.
- **No supplier id on `PublicListing`** — the listing page reads it separately (`getPublishedListingWithSupplier()`). "Sold by" links to `/suppliers/[id]` only when `getPublicSupplierById()` finds a public profile (Verified, active); otherwise it stays plain text. Listing cards never link the supplier (the card is one link to the listing). The id also drives "More from {supplier}" and its `/listings?supplier=<id>` View All.
- **Listing rails** — `ListingRail` (`features/listings/components/listing-rail.tsx`) is the shared titled row with a View All button (scrollable row on phones, grid from `sm`). The homepage sections, the Live page's listings and the listing page's "More from {supplier}" / "Similar items" all use it.
- **`getPublishedListingCovers()` only returns covers for `status = 'Published'`**, while `getPublishedListings()` also includes `OutOfStock` — a pre-existing, unfixed query inconsistency (an out-of-stock listing's cover photo can silently fail to show even if one exists), discovered during migration, not introduced by it.
- **GMV design mismatch**: an earlier wireframe pass showed "GMV This Week" with abbreviated formatting (`£4.2k`); the actual, deliberately-built feature is **monthly** GMV with full formatting (`£12,450.00`, via `formatPrice()`). No weekly aggregation exists. Treat the wireframe's copy/format as needing correction to match the real feature, not as a spec for new weekly-GMV work.
- **The 60-minute countdown and "Upcoming Listings" panel are real, shipped features with no wireframe representation at all** in the supplier live-session workspace design — building that screen will require inventing UI for functionality the design doesn't show an example of, not skipping it.
- An earlier wireframe pass included a purchase-queue and chat panel in the live viewer — neither has any backing implementation, and the queue concept was explicitly rejected as a product decision (see `orders.md`/`live-sessions.md`). If a future design still shows these, treat it as unresolved scope requiring a product decision, not something to build to match the picture.

## Approach for Remaining UI Work

1. Reuse the existing primitives and shell before creating anything new — check `components/ui/` and `components/layout/` first.
2. Keep new feature-specific presentation directly under `features/<feature>/components/` — no `components/ui/` subfolder inside a feature.
3. Keep route files thin: fetch via existing queries, compose feature components. Don't accumulate logic in `app/`.
4. Preserve all business logic exactly — a UI migration restyles, it does not change what an action/RPC computes, validates, or authorizes.
5. Where a design conflicts with the actual domain (a state that doesn't exist, a field that isn't queried, a capability that isn't real), adapt the design and say so explicitly — don't silently invent data or reintroduce a rejected concept to match a picture.