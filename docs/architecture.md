# Architecture
 
How VintAI is put together: feature boundaries, dependency direction, and the infrastructure everything else builds on. For domain/business rules, see the other `/docs` files — this document is about *structure*, not what the business rules are.
 
## Stack
 
Next.js App Router + TypeScript. Supabase (Postgres, Storage, RLS, Realtime). Cloudflare Stream (WHIP ingest / WHEP playback). Stripe (manual-capture payments, GBP only). OpenAI vision (grading). Zod (all validation). Vitest. Tailwind v4 (CSS-based `@theme`, no `tailwind.config.ts`) with shadcn-style primitives built on `@base-ui/react` (not Radix — do not assume Radix-only conventions like `asChild` exist here; verified this project's `Button` has no such implementation). pg_cron is enabled and already used for scheduled jobs.
 
## Directory Structure
 
```
src/
  app/                     routes only — thin, no business logic
  features/
    auth/          actions, queries, validation, authorization, routing, server helpers
    listings/       actions, queries, validation, components
    live-sessions/  actions, queries, validation, components, realtime
    grading-jobs/   actions, queries, validation, components, ai
    orders/         actions, queries, validation, components, data
  components/
    ui/            generic, feature-agnostic primitives
    layout/        shared app shell (nav, user menu) — knows role/route, nothing domain-specific
  lib/             currency.ts, stripe/, google/, cloudflare/, supabase/
  utils/utils.ts   the cn() className helper (not @/lib/utils)
```
 
Each feature owns its own `actions` (Server Actions), `queries` (Supabase reads), `validation` (Zod schemas), and `components` (feature-specific UI). This split is consistent across every feature and should be preserved when adding new functionality.
 
## Dependency Direction
 
```
components/ui  ←  feature components  ←  feature actions/queries/validation  ←  domain (DB/RPCs)
```
 
- `components/ui/*` must never import a feature, a query, an action, Supabase, or anything domain-specific. A primitive like `StatusPill` takes a generic `tone` prop; it has no idea what "Paid" or "Shipped" means. Feature code owns that mapping (see `features/orders/components/order-status-pill.tsx` for the established pattern).
- `components/layout/*` (the app shell) may know the authenticated user's role and the current route — nothing more. It resolves the profile itself via the existing `getCurrentUserProfile()`; it does not implement its own role-determination logic, and it is not itself an authorization mechanism (see `authorization.md`).
- Route files (`app/**/page.tsx`) fetch data and compose feature components. They should not accumulate presentation logic or business rules.
- One documented, accepted exception to strict feature isolation: `features/listings/components/listing-detail.tsx` imports `BuyNowForm` from `features/orders/components/`. This is pre-existing (not introduced during the UI migration) and unavoidable — buying an item is inherently an orders concern, and a listing detail page has to expose that action somehow. The dependency is one-directional; `orders` components never import from `listings`.
## Server/Client Component Boundaries
 
Prefer Server Components. Only make a component `'use client'` when it genuinely needs browser-side state or interaction (e.g. `usePathname()` for nav active-states, a countdown timer, an `AlertDialog`'s open/close state, WebRTC/`RTCPeerConnection` handling). Do not convert an entire page to a Client Component because one child needs interactivity — isolate the interactive piece instead.
 
## RLS and RPC Conventions (see `authorization.md` for the full picture)
 
Two deliberate, coexisting patterns:
- **`SECURITY DEFINER` RPC** for anything needing an atomic multi-step transition or ownership logic that plain RLS can't express cleanly (state transitions, `present_listing()`, media capture).
- **Plain RLS-backed reads/writes** (`SECURITY INVOKER` or a direct client call) where RLS alone already correctly scopes the operation (GMV aggregation, presentations' own insert/update, most `_select_*` policies).
State-transition RPCs use an **atomic conditional `UPDATE`** — the expected current status is part of the `UPDATE`'s own `WHERE` clause, never a separate read-then-write. This is what makes concurrent or repeated calls safe without extra locking.
 
## Realtime

- **Viewers: live rooms, not Supabase Realtime.** Every live update a viewer sees (item switches, upcoming list, grading, viewer count, session end) comes from the session's live room on the `live-rooms/` Cloudflare Worker (see `live-sessions.md`, "Live Updates and the Viewer Count"). Design rules: audience features go only through the room; rooms wake only on events; an update carries everything the page needs, so viewers never call back. **New audience-facing realtime features (chat, reactions, bids) must go through the room too, batched per room**, never Supabase Realtime, whose per-viewer messages and connection caps don't fit large audiences.
- **Publishing:** server code calls the helpers in `features/live-sessions/realtime/live-room.ts` after its database write succeeds. They never throw, and they do nothing when `LIVE_ROOMS_URL` / `LIVE_ROOMS_PUBLISH_SECRET` aren't set.
- **Supabase Realtime** is no longer used by the app for viewers. The `supabase_realtime` publication on `presentations` and `live_session_selected_listings`, and the `live-session:%` realtime.messages policies, are left in place but unused.

## Infrastructure Notes Worth Knowing

- **Public data cache** (`lib/cache/public-cache.ts`, 2026-11-18). The browsing pages (home, `/listings`, listing pages, `/live`, `/suppliers`, supplier pages) read public data through `features/*/queries/cached.ts`, which wrap the plain queries in Next's `unstable_cache`. Rules:
  - Cached loaders use `publicSupabase()`, a sign-in-free client, never the cookie client, so nothing personal is cached. Only add a query whose result is the same for every visitor (published data under the `*_select_public` policies, RPCs granted to `anon`). Per-person data (user menu, a supplier's own listings, orders, checkout) is never cached.
  - Only successful, non-empty results are stored (`isCacheableResult`); a failed read is shown but not shared. Results must be JSON: a query returning a `Map` or `Set` is cached as arrays and rebuilt in its wrapper.
  - Every write that changes public data calls `refreshPublicData(PUBLIC_TAGS.<tag>)` after it succeeds (immediate expiry, not stale-while-revalidate). Anything no app code sees (e.g. the pg_cron expiry sweep) catches up within the 60 s backstop. **A new write path that changes listings, stock, live sessions, reviews or public supplier profiles must add its refresh**, and `lib/cache/refresh-points.test.ts` lists them.
  - The watch page's shared data is cached per session (`getCachedWatchPageData`, tag `liveSessionTag(id)`, 2026-11-20); see `live-sessions.md`.
  - **When the database struggles** (2026-11-20, after a free-plan test where 500 shoppers' uncached searches piled up and never recovered), each entry, per server process: makes **one** refill at a time (visitors missing together share it); on a real error (`{ ok: false }`, `{ kind: 'error' }`, a thrown error) serves the **last good copy**, never covering up a genuine "not found" or empty result; and after a failed or empty refill **pauses** `REFILL_PAUSE_MS` (5 s) before asking again, a pause any refresh of its tags ends at once. So a page costs at most one read every few seconds however many visitors arrive.
 
- **pg_cron** is enabled and already has two scheduled jobs: one expiring stale `Scheduled` sessions that never started, and one sweeping for `Live` sessions that exceeded their 60-minute cap. Prefer reusing this mechanism over introducing new background-job infrastructure.
- **Currency** is centralized in `lib/currency.ts` (`formatPrice()`, `toStripeAmount()`, `STRIPE_CURRENCY`). Never format a price or convert to Stripe's smallest unit inline.
- **Country/phone validation** is centralized in `features/orders/data/countries.ts` and `features/orders/validation/phone.ts` (using `libphonenumber-js` — no custom regex table).