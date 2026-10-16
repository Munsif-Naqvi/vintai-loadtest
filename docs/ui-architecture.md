# UI Architecture

The current state of the UI system, what's already migrated, the conventions established so far, and known domain-vs-design conflicts. This document exists specifically for whoever picks up the remaining UI implementation work — read it before writing any new UI code.

## Stack Specifics That Are Easy to Get Wrong

- **Tailwind v4**, CSS-based config (`@theme` in `globals.css`) — there is no `tailwind.config.ts`.
- Primitives are built on **`@base-ui/react`**, not Radix. Do not assume Radix-only conventions exist — `Button` was directly verified to have **no `asChild` implementation**; to style a `Link` as a button, use the component's own exported `buttonVariants(...)` class-generator directly on the `Link`, not a wrapping `<Button asChild>`.
- The `cn()` className helper lives at **`@/utils/utils`**, not the more commonly-assumed `@/lib/utils`.
- `--font-mono` is wired to a real loaded webfont (`var(--font-geist-mono)`, via `next/font` in the root layout). A previous, now-fixed bug had `--font-sans` circularly self-referencing instead of pointing to the equivalent `--font-geist-sans` — if font-related styles ever look wrong, check this wiring first before assuming a Tailwind/CSS issue.

## Design Tokens

VintAI's brand palette (deep green primary, amber CTA accent) has been applied to the existing shadcn-style token system in `globals.css` — **additively**, not as a parallel system:
- `--primary`, `--border`, `--input`, `--ring`, `--muted-foreground` were **overridden** with brand-appropriate values, because those slots' existing *purpose* already matched what was needed.
- `--brand-amber` (+ `-foreground`) is a **new** token, kept deliberately separate from `--accent` — `--accent` already has an established meaning in this theme (a quiet, neutral hover tint) that is different from the wireframe's vivid CTA color; overloading it would have silently changed existing hover behavior.
- `--success`, `--warning`, `--info` (+ `-muted` pale companions) are new semantic tokens for status pills/badges, matching the pattern of a saturated "text" color paired with a pale background — not a solid-fill-plus-white-text pattern, since that's not how any status indicator in the approved design actually looks.
- `--destructive` was **left untouched** — the wireframe's red converts to almost the exact same OKLCH value already there.
- `--sidebar`, `--sidebar-foreground`, `--sidebar-accent`, `--sidebar-border` (previously unused anywhere in this app) were **repurposed** for the app shell's dark nav bar surface, rather than inventing a new set of tokens for the same concept.
- The full source palette (including brand-green shades not yet mapped to any live token) is preserved as a comment block at the top of `globals.css` for future reference.
- Dark mode values for the new/changed tokens are a **mechanically-derived best effort** — the approved wireframe has no dark-mode design anywhere in it. Treat these as placeholders that prevent obviously broken colors, not as an approved dark theme.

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

`Button` (variants: `default`, `outline`, `secondary`, `ghost`, `destructive`, `link`, `amber` — the `amber` variant was added deliberately because the wireframe uses that exact CTA treatment across multiple unrelated features, meeting the bar for extending a shared primitive rather than duplicating styling per call site), `Input`, `Label`, `Card` (+ `CardHeader`/`CardTitle`/`CardDescription`/`CardContent`/`CardFooter`), `Badge`, `StatusPill`, `EmptyState`, `Skeleton`, `Field`. `AlertDialog` is used throughout (confirmations for Mark as Shipped / Mark as Received) but its own file contents have never been directly inspected in this project's history — it's used only via its public wrapper API, never modified.

## The Application Shell

`components/layout/app-shell.tsx` — a Server Component. It resolves the authenticated profile itself via the existing `getCurrentUserProfile()`; it does **not** implement its own role-determination logic, and relies entirely on the existing Proxy/`authorizeRoute()` having already guaranteed which route tree it's rendering inside (see `authorization.md`). Applied via three separate `layout.tsx` files — `app/supplier/layout.tsx`, `app/reseller/layout.tsx`, and `app/(marketplace)/layout.tsx` — each a trivial one-line wrapper; all real logic lives in the one shared component. These never run simultaneously; each only applies to its own route subtree, and none of them conflict with the root `app/layout.tsx` (which owns `<html>`/`<body>`/fonts) — Next.js layouts nest, they don't compete.

`(marketplace)` is a **route group** — invisible in the URL — created specifically so the shell could wrap the public marketplace and listing-detail pages without also reaching into `/live`, `/checkout`, or auth pages, which remain outside it and unaffected.

Only two pieces of the shell are Client Components (`NavLinks`, for `usePathname()`-based active-state; `UserMenu`, for the dropdown's open/close state) — the shell itself stays server-rendered.

**A domain-vs-design conflict already resolved, not to be reintroduced:** an earlier wireframe's nav included a "switch role" control implying a reseller/supplier toggle. Roles are permanent (see `authorization.md`) — there is no such capability. This was replaced with a static, non-interactive role badge.

## What's Been Migrated So Far

- **Design foundation** (tokens, primitives) and the **application shell** — complete.
- **Reseller orders** (`/reseller/orders`, `/reseller/orders/[orderId]`) — complete, including loading/empty/error states via Next.js's own `loading.tsx`/`error.tsx` conventions, and the Mark as Received confirmation dialog (restyled only; underlying `completeOrder()` logic untouched).
- **Marketplace and listing detail** (`(marketplace)/page.tsx`, `(marketplace)/listings/[id]/page.tsx`) — complete, same `loading.tsx`/`error.tsx` pattern. `BuyNowForm` was restyled (presentation only, every branch condition unchanged).

**Not yet migrated**: supplier listings management, supplier live-session workspace (broadcast/present/grade), supplier orders, checkout. These still use the pre-migration plain styling.

## Known Data Gaps Surfaced During UI Work (do not fabricate around these)

- **No supplier business name** in the public listings or orders queries — only the supplier's public `display_name` (now included in public listing reads and shown in the supplier directory, `/suppliers`). A wireframe showing a separate business name reflects data that doesn't exist; don't invent it client-side.
- **No connection between listing cards and live-session state** — a "Live now" badge/banner on a listing still needs a genuinely new query, not a styling change. Supplier-level live/upcoming status exists only in the supplier directory and profiles (`fetchSupplierSessionStatuses()`, using `deriveBuyerAvailability()`).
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