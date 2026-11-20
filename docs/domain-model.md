# Domain Model

Core entities, their relationships, ownership, and the invariants that matter. Field lists here are the ones relevant to understanding the domain — not exhaustive column dumps; read the actual migration for full schema when implementing.

## Entity Relationship Overview

```
users (auth profile)
  └─ listings (owned by a supplier)
        ├─ listing_media (photos)
        └─ presentations (a listing being shown during a live session)
              └─ grading_jobs (an AI check run against one presentation)
                    └─ grading_job_media (the photos submitted for that check)
  └─ live_sessions (owned by a supplier)
        ├─ presentations (belongs to a live_session AND a listing)
        ├─ live_session_selected_listings (optional pre-selected "upcoming" set)
        └─ live_session_viewers (retired presence; see below)
  └─ orders (belongs to a listing, not a presentation — see below)
```

**Orders belong to Listings, not Presentations.** This is a deliberate, load-bearing decision: a reseller buys a *listing*, independent of which live session or presentation (if any) it was being shown during at the time. A listing can be bought without ever having been presented live at all (via the marketplace/listing-detail page directly). Do not add a `presentation_id` to `orders` or otherwise couple purchase to a specific presentation event.

## `users`

1:1 with Supabase Auth (`auth.users`) via a trigger (`handle_new_user()`) that inserts a matching row on signup. A valid Auth session does **not** guarantee a `users` profile row exists — always treat profile lookup as a distinct, potentially-null step (see `authentication.md`).

Key fields: `role` (supplier or reseller — **see the case-mismatch warning below**), `supplier_verification_status` (`NotApplied` / `Pending` / `Verified` / `Rejected` — four values, not three), `display_name` (nullable at the DB level, 1–80 chars when present, required by application-level validation at signup).

⚠️ **Discovered inconsistency, not resolved in this documentation pass:** the original `create_users_table` migration constrains `role` to `check (role in ('user', 'admin'))`. No migration in this repository ever alters that constraint. The signup trigger (`handle_new_user()`) inserts `role = 'Supplier'` or `role = 'Reseller'` (capitalized) — which satisfies neither the original constraint nor the application's own `UserRole = 'supplier' | 'reseller'` TypeScript type (lowercase). As written in this snapshot, the trigger would fail its own check constraint. This strongly suggests the live database has additional migrations not present here. **Verify the actual live constraint and stored casing before writing code that assumes either casing.**

## `listings`

Owned by a supplier (`supplier_id`). Public/marketplace-facing fields: `title`, `description`, `brand`, `category`, `pieces_per_bale`, `price` (`numeric(12,2)`, GBP, per bale — not per item), `available_quantity`, `declared_grade`, `status`.

**`declared_grade` is `'A' | 'B'` only, by application convention (Zod validation, TypeScript types) — not currently DB-enum-enforced.** The column itself is plain `text` in the migrations available here (see the architecture doc's "known gap" note — a later migration assumes an enum that was never created). Do not introduce C/D grades regardless of what any older design artifact shows.

Status lifecycle: `Draft → Published ⇄ OutOfStock → Archived`. See `listings.md` for the full lifecycle and inventory rules.

## `listing_media`

Belongs to a `listing`. At most one row per listing may have `is_cover = true` (enforced by a partial unique index, not application logic). No ownership column of its own — callers must verify listing ownership themselves before mutating.

## `live_sessions`

Owned by a supplier (`supplier_id`). Status: `Scheduled → Live → Ended` or `→ Expired` (automatic, distinct from a manual `Ended`). `started_at` is the authority for the 60-minute duration cap — never `scheduled_start_at`. See `live-sessions.md`.

## `live_session_selected_listings`

A supplier's optional, pre-selected set of listings they intend to present, shown to viewers as "upcoming." Purely presentational curation — has no effect on what can actually be presented (the ad-hoc presenting picker is separate and unrestricted by this table). See `live-sessions.md` and `presentations.md`.

## `live_session_viewers`

**Retired (2026-11-19).** It held anonymous viewer presence for the viewer count; viewers are now counted by the session's live room. Its functions are no longer callable (`20261119120000_retire_viewer_presence_rpcs.sql`), and the table remains only because `end_live_session()` still clears it. See `live-sessions.md`.

## `presentations`

Links a `live_session` to a `listing` currently (or previously) being shown. `ended_at IS NULL` means it's the currently-active presentation for that session. **A supplier can present the same listing more than once within a session** — there is no uniqueness constraint preventing this, and the "Upcoming" viewer UI is built around this fact (see `presentations.md`).

## `grading_jobs`

Belongs to a `presentation` (not directly to a listing). Two genuinely distinct status/result concepts, easy to conflate:

- `status` (`grading_job_status`: `Pending / Processing / Completed / Failed`) — the job's own lifecycle.
- `assessment_status` (`grading_assessment_status`: `assessable / uncertain`) — whether the AI felt it could assess the item at all.
- `verification_result` (`Match / Mismatch / Uncertain`) — the **application's own derived comparison** between the AI's `observed_grade` and the listing's `declared_grade`. The AI model is never shown the declared grade and never asked to compare against it — see `grading.md` for why this separation matters and is deliberate.

Other fields: `observed_grade`, `confidence` (0–1), `assessment` (free text explanation of physical condition), `defects_found` (JSONB array), `uncertainty_reason`, `verification_reason`, `raw_ai_response`, `model`, `prompt_version`, `failure_reason`.

## `grading_job_media`

The 1–3 photos submitted as input to a specific grading job, ordered by `image_number` (unique per job).

## `orders`

Belongs to a `listing` (`listing_id`) and a reseller (`buyer_id`). **No `supplier_id` column of its own** — the owning supplier is reached only via `listing_id → listings.supplier_id`. This join is why every supplier-side order query/RLS policy goes through `listings`, not a direct column.

Stores an **immutable snapshot** taken at purchase time: `unit_price`, `total_price`, `listing_title`, full shipping address (recipient, phone in E.164, address lines, city, region, postcode, country as ISO code), and whether Google recognized the address (`address_recognized`, tri-state — see `orders.md`). This snapshot is never recomputed from the listing's current price or the reseller's current profile, even if either changes later. `order_number` is a human-readable identifier (`VNT-####`), distinct from the row's UUID.

Status lifecycle: `Pending → Paid → Shipped → Completed`, or `Pending → Payment Failed` (terminal). **No `Cancelled` state exists.** See `orders.md` for the full lifecycle and why it doesn't map 1:1 onto every prior spec's assumptions.

## GMV

Not an entity — a **derived aggregation**, computed on demand from `orders` (`SUM(total_price)` for qualifying statuses within a calendar month, scoped to a supplier via the `listings` join). There is no stored/mutable GMV counter anywhere on `users` or any other table. See `payments.md`.