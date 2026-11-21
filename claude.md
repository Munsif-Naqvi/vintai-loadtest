# CLAUDE.md

Permanent context for working on VintAI. Read this first. The repository itself is the source of truth for implementation details — this file exists so you don't have to rediscover the architecture from scratch, not to replace reading the actual code.

## What VintAI Is

A live wholesale marketplace for used/vintage clothing bales. Suppliers broadcast live video, present specific listings during a broadcast, and can run an AI grading check on an item live, with results shown to viewers in real time. Resellers watch and buy directly via a fixed-price **Buy Now** flow — no cart, no bidding, no reservation queue. VintAI is GBP-only; there is no multi-currency support.

## Tech Stack

- **Next.js App Router + TypeScript**
- **Supabase** — Postgres, Storage, Row Level Security, Realtime (Broadcast + postgres_changes)
- **Cloudflare Stream** — WHIP (supplier broadcast ingest), WHEP (viewer playback)
- **Stripe** — manual-capture payments, GBP
- **OpenAI (vision)** — AI grading of presented items
- **Zod** — all input validation
- **Vitest** — automated tests
- **Tailwind v4** (CSS-based `@theme` config, no `tailwind.config.ts`) + shadcn-style primitives built on **`@base-ui/react`** (not Radix — some shadcn conventions like `asChild` do not exist here)
- **pg_cron** — already enabled, used for scheduled DB-side jobs (e.g. expiring overdue live sessions)

## Core Architecture

Feature-based. Dependency direction is strict:

```
UI primitives (components/ui) ← feature components ← feature actions/queries ← domain/DB
```

src/
app/ Next.js routes — kept thin, compose feature components
features/
auth/ actions, queries, validation, authorization, routing, server helpers
listings/ actions, queries, validation, components
live-sessions/ actions, queries, validation, components, realtime
grading-jobs/ actions, queries, validation, components, ai
orders/ actions, queries, validation, components, data
components/
ui/ generic, feature-agnostic primitives (Button, Card, Badge, StatusPill, StatCard, Dialog, EmptyState, Skeleton, Field, Input, Label)
layout/ shared app shell (AppShell, nav, user menu) — knows role/route, nothing domain-specific
lib/ cross-cutting infra: currency.ts, stripe/, google/, cloudflare/, supabase/
utils/utils.ts the cn() className helper (note: NOT @/lib/utils)


**Rules that matter:**
- Route files (`app/`) fetch data and compose — they do not contain business logic.
- Business/domain logic lives in `actions`, `queries`, `validation`, and Postgres RPCs — never in UI components.
- `components/ui/*` must never import a feature, a query, an action, or anything domain-specific. Feature code maps its own domain state onto generic primitive props (e.g. an order status maps to a `StatusPill` tone — `StatusPill` itself has no idea what "Paid" means).
- Currency formatting/Stripe-amount conversion goes through `lib/currency.ts` only — never a hardcoded `£`/`$` or inline `* 100`.

## User Roles

Exactly two, chosen once at signup, **permanently fixed** — an account is never both, and there is no "switch role" capability anywhere in the domain. Suppliers additionally have a `supplier_verification_status` (`NotApplied` / `Pending` / `Verified`); only `Verified` suppliers can create listings or go live.

## Domain Entities & Relationships

- **`listings`** — owned by a supplier (`supplier_id`). `price` is `numeric(12,2)` GBP. `declared_grade` is **`'A' | 'B' | 'C'`** (Grade C was added in `20261008160450_adding_grade_c.sql`; there is no D). Definitions match the AI grading prompt: A good condition, B imperfect but wearable, C poor condition.
- **`live_sessions`** — owned by a supplier. Has an optional pre-selected set of "upcoming" listings (`live_session_selected_listings`) and ephemeral, auto-expiring viewer presence (`live_session_viewers`).
- **`presentations`** — links a `live_session` to a `listing` currently (or previously) being shown. A supplier can present the same listing more than once in a session.
- **`grading_jobs`** — belongs to a `presentation`. Separate from `verification_result` (`Match`/`Mismatch`/`Uncertain` + a numeric confidence), which is only meaningful once the job itself is `Completed`.
- **`orders`** — belongs to a `listing` (→ supplier, via join) and a `buyer_id` (reseller). Stores an **immutable snapshot** of `unit_price`/`total_price` and the full shipping address *as entered at purchase time* — never recomputed from the listing's current price or the reseller's current profile.
- **GMV** — always *derived* from `orders` on demand (a SQL aggregation), never a stored/mutable counter on any user record.

## State Machines & Business Rules

- **Listing**: `Draft → Published ⇄ OutOfStock` (auto-toggles on quantity, both from purchases and supplier edits) `→ Archived`.
- **Live session**: `Scheduled → Live → Ended` (manual) or `→ Expired` (automatic, 60-minute cap from `started_at` — never `scheduled_start_at` — enforced by a pg_cron sweep every 30s *and* inline boundary checks in `present_listing()`/grading-job creation, not just one or the other). A supplier needs at least one `Published` listing to go live at all.
- **Order**: `Pending → Paid → Shipped → Completed`, or `Pending → Payment Failed` (terminal). **There is no `Cancelled` state.** Every transition RPC is atomic and conditional — the expected current status is part of the `UPDATE`'s own `WHERE` clause, never a separate read-then-write — this is what makes concurrent/repeated calls safe.
- **Address recognition** (Google Geocoding): purely informational, **never blocks checkout**. Stored as a tri-state (`recognized` / `not_recognized` / `null = never checked`) — `null` must never be conflated with a genuine `not_recognized`.
- **Phone numbers**: country must be selected before phone entry; validated country-aware via `libphonenumber-js`, normalized to E.164 before storage. Server always re-validates independently — never trusts a client-supplied country, calling code, or normalized value.

## Authentication & Authorization

- Supabase Auth for identity; `public.users` is a **separate** profile row — a valid session does not guarantee a profile exists.
- Route protection happens via a Proxy + `authorizeRoute()`, enforced **before** a page renders. Navigation/UI visibility is presentation only and must never be treated as a security boundary.
- RLS is the real backstop on every table. Two established, deliberate patterns:
  - **`SECURITY DEFINER` RPC** for anything needing an atomic multi-step transition or ownership logic RLS alone can't express (e.g. order transitions, `present_listing()`).
  - **Plain RLS-backed reads/simple writes** (`SECURITY INVOKER` or direct client calls) where RLS alone already correctly scopes the operation (e.g. GMV aggregation, presentations' own insert/update).
- Never rely on hiding a UI element as the actual access control.

## Constraints That Must Not Be Casually Changed

- GBP-only — no exchange rates, no currency field, no multi-currency scaffolding.
- No cart, reservation, queue, or wishlist — fixed-price Buy Now only.
- No chat feature — explicitly rejected; do not reintroduce it.
- Grades are A/B/C only.
- Order/shipping snapshots are immutable historical records.
- Atomic-conditional-`UPDATE` pattern for all state-transition RPCs.
- `components/ui/*` stays domain-agnostic; `cn()` lives at `@/utils/utils`; `Button` has no `asChild`.
- Existing feature folder boundaries — don't reorganize without a genuine architectural reason.

## How to Approach Implementation

1. **Inspect before assuming.** Files like `components/ui/*`, the root `layout.tsx`, `globals.css`, and the Tailwind setup are pre-existing and have surprised past sessions more than once (naming differences, a different underlying primitive library, a genuine wiring bug). Ask to see a file rather than guess its contents when a decision depends on it.
2. **Verify, don't assert.** Prefer a real grep/test/syntax-check over confidence. Several real bugs in this project were only caught this way (a missing migration, an unlogged DB error, a false "address recognized" result, a circular CSS variable reference).
3. **Don't fabricate missing data.** If a design or request implies data the current queries don't provide (e.g. a supplier's business name on a public listing, live-session status on the marketplace grid), report the gap — don't invent a join or a placeholder value silently.
4. **Preserve domain/business logic during UI work.** A visual migration should not change an action, query, RPC, or state machine unless the change is genuinely required and explicitly called out.
5. **Flag conflicts, don't silently resolve them toward the design.** Where a wireframe or request contradicts actual domain behavior, the domain wins — adapt the design, explain why, and let the human confirm.
6. **Comments explain why, briefly.** Write a comment only for what the code can't say: a non-obvious reason, a security/RLS boundary, a race or ordering constraint, a third-party quirk, or a workaround. Keep it to 1–2 lines; go longer only for a real gotcha. Never record history in comments (milestones, refinement or stage numbers, dates, "previously…", "unchanged from before") — that belongs in commits and `/docs`. Don't restate what the code or a type already says.

## Further Documentation

Detailed, longer-form documentation for specific milestones and architectural analyses lives under `/docs`. Consult it for depth beyond what belongs in this file:

- **Product/feature summaries** — plain-language write-ups of what's been built and why, useful for onboarding without reading every file.
- **Migration/status checkpoints** — what changed, what was tested, what remains for major milestones (payments, GMV, live viewer count, session duration limits, currency migration, etc.).
- **UI design-integration analysis** — the design system, component boundaries, and the incremental UI migration plan/stages, including known design-vs-domain conflicts already identified (e.g. missing supplier-name/live-status data, grade A–D vs A/B, GMV period/formatting).

If a `/docs` file and the actual code ever disagree, the code is correct — docs describe intent and history, not a live contract.