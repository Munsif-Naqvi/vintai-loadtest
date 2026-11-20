# Mobile Architecture

How the planned React Native app fits onto the existing VintAI platform: what it reuses, what it rebuilds, where business logic lives, and how mobile code is kept isolated from the web app. For the endpoint list see `api-contract.md`; for native technology see `native-integrations.md`.

Tags: **[V]** verified against the repository or pinned package source · **[P]** approved plan, not yet implemented · **[A]** assumption still to validate.

## A. Architecture Principles

- **Mobile is an additional client of the existing platform**, not a second VintAI. [P]
- **Backend functionality and business logic stay centralised.**
  - [V] Today: Server Actions under `src/features/*/actions/`, Postgres RPCs and RLS in `supabase/migrations/`, the Stripe webhook at `src/app/api/stripe/webhook/route.ts`, and the pg_cron sweeps.
  - [P] Mobile calls into these; it does not re-implement them.
- **Reuse wherever practical**: types, Zod schemas, pure domain helpers and Supabase queries that are genuinely platform-independent (section C). [P]
- **Never duplicate a business rule in mobile.** UI-level checks (hiding a button for an unverified supplier) are presentation only, exactly as in the web app. The server or database re-checks everything, per `docs/authorization.md`. [V for web; P for mobile]
- **Preserve web compatibility.** [P] The approved web-side changes are listed in section D. Each keeps existing web behaviour, with one deliberate security fix (checkout resume, see `api-contract.md`).

## B. Web/Mobile Separation

React DOM components cannot be reused as React Native UI.

- [V] Web components render HTML elements (`div`, `video`, `select`, `form`), use Tailwind classes, `@base-ui/react` primitives and `next/link`, and some depend on browser APIs:
  - `navigator.mediaDevices`, `HTMLVideoElement` and a `canvas` in `src/features/live-sessions/components/browser-broadcaster.tsx`;
  - `useActionState` with Server Actions.
- React Native renders native views (`View`, `Text`, `RTCView`) with no DOM, no CSS cascade and no Canvas.
- What *can* cross over is code with no rendering and no platform APIs.

| Existing web code | Mobile approach |
|---|---|
| React DOM components (`src/components/**`, `src/features/*/components/**`) | Rebuild with React Native components [P] |
| Tailwind / `globals.css` tokens / `@base-ui/react` | Rebuild with native styling. The design tokens in `docs/ui-architecture.md` are the visual reference [P] |
| Pure business logic (e.g. `src/features/live-sessions/broadcast-lifecycle.ts`) | Reuse where platform-independent (section C) [P] |
| TypeScript types (`src/features/*/types.ts`) | Reuse where compatible [P] |
| Zod schemas (`src/features/*/validation/*.ts`) | Reuse where compatible [P] |
| Data queries (`src/features/*/queries/*.ts` taking a `SupabaseClient`) | Reuse after inspection. Most take the client as a parameter and have only type imports [V]. Some files under `queries/` are Server Actions (`'use server'`) and are not shareable |
| Server Actions | Replace with authenticated `/api/mobile/*` routes over shared core functions, or with direct Supabase calls where RLS/RPCs already enforce the rule (section D) [P] |
| Browser APIs (`getUserMedia`, Canvas, `RTCPeerConnection`, Stripe Elements) | Replace with native equivalents: `react-native-webrtc`, the frame-capture module, Stripe PaymentSheet [P] |

**Page-level composition** is also rebuilt, not shared. [V] Route files such as `src/app/live/[sessionId]/watch/page.tsx` and `src/app/supplier/live-sessions/[sessionId]/present/page.tsx` combine several queries and build cover-image URLs with `getPublicUrl`. Mobile screens reproduce that composition using the same queries.

## C. Shared Code Boundary

[P] Mobile imports root code **only** through `mobile/src/shared.ts`, an allowlisted barrel that re-exports specific files. Shared modules must not depend on:

- Next.js (`next/*`, `'use server'`, `revalidatePath`, `redirect`, `cookies`/`headers`);
- browser globals or DOM APIs (`window`, `document`, `navigator`, `File`, Canvas);
- React Native or Expo (shared code must keep working in the web app and in Vitest);
- server-only runtime functionality: `process.env` secrets, the service-role client (`src/lib/supabase/service-role.ts`), `src/lib/supabase/server.ts`, `src/lib/stripe/`, `src/lib/cloudflare/`, `src/lib/google/`, `src/features/grading-jobs/ai/`.

Shared modules should also not import React, so that they stay pure and don't pull a second React into either bundle.

**Candidates inspected (imports and runtime APIs checked) [V]:**

| Module | Notes |
|---|---|
| `src/features/live-sessions/broadcast-lifecycle.ts` | Pure; no imports |
| `src/lib/currency.ts` | `Intl.NumberFormat` (`en-GB`, GBP). Hermes support is [A] |
| `src/lib/datetime.ts` | `Intl.DateTimeFormat` with `timeZone` + `formatToParts`. Hermes support is [A]; must be checked on device |
| `src/data/countries.ts`, `src/data/phone.ts` | `phone.ts` imports `libphonenumber-js` |
| `src/features/orders/validation/shipping.ts` | Zod + `src/data/*` |
| `src/features/live-sessions/validation/create-live-session.ts` | Zod + `src/lib/datetime.ts` |
| `src/features/live-sessions/validation/grading-result-broadcast.ts`, `src/features/grading-jobs/validation/{grading-response,grading-started-broadcast}.ts` | Zod only |
| `live-rooms/src/protocol.ts` (live-room messages, close codes), `src/features/live-sessions/live-room-payloads.ts` (checks on what a room sends) | Plain TypeScript / Zod; the payload file imports only types and the Zod schemas above |
| `src/features/grading-jobs/hooks/verification-tone.ts`, `src/features/orders/hooks/{status-description,supplier-status-description}.ts` | Pure mappers despite the `hooks/` folder name |
| `src/features/*/types.ts` | Types; `listings/types.ts` imports the create-listing Zod schema |
| `src/features/auth/routing/{authorize-route,get-post-auth-route}.ts` | Pure, but return **web paths** (`/supplier/pending` …); mobile maps the results to its own routes |
| Queries: `src/features/listings/queries/{get-published-listing-by-id,search-listings,get-my-listings}.ts`, `src/features/live-sessions/queries/{get-public-live-sessions,get-my-live-sessions,get-selected-listings-for-live-session,get-upcoming-listings-for-live-session}.ts`, `src/features/presentations/queries/get-presenting-context.ts`, `src/features/orders/queries/*.ts`, `src/features/grading-jobs/queries/*.ts`, `src/features/auth/queries/get-profile-by-id.ts` | Take a `SupabaseClient` parameter; type-only Supabase import; no Next/DOM |

**Not shareable [V]:**
- every file with `'use server'`, including `src/features/live-sessions/queries/get-broadcast-connection-info.ts` and `get-live-session-ingest.ts`;
- `src/features/live-sessions/hooks/use-live-room.ts` (`'use client'`, browser `WebSocket`). Its pure parts, `applyRoomMessage` and `reconnectDelay`, are small enough to copy; the mobile watch screen follows the same behaviour (`api-contract.md` § Live Room).

**Enforcement [P]:** mobile ESLint `no-restricted-imports` blocks:
- `**/actions/**` and `**/components/**`;
- `src/lib/supabase/{server,service-role,middleware}` and `src/lib/{stripe,cloudflare,google}/**`;
- `src/features/grading-jobs/ai/**`;
- `next/*`.

Only `mobile/src/shared.ts` may reference `../src`.

## D. Backend Architecture

```text
Mobile app ──Bearer JWT──▶ /api/mobile/* route handlers ──▶ shared server core functions ──▶ Supabase / Cloudflare / Stripe / OpenAI / Google
     │                                                              ▲                │
     │                                                 existing Server Actions (web)   └──publish secret──▶ live room
     ├──user JWT──▶ Supabase directly (RLS-scoped reads, RPCs whose own checks fully enforce the rule)          │
     └──WebSocket (no token)──▶ live room (one Durable Object per session) ◀────────────────────────────────────┘
```

- **Server Actions stay** for the web. [V] They currently authenticate with cookies through `createClient()` in `src/lib/supabase/server.ts`, which stays unchanged. [P]
- **Shared core functions** [P]: the logic of each mobile-needed action moves into `src/features/*/server/*-core.ts`.
  - **Signature:** each takes `(ctx: { supabase, user }, input)` and returns plain data plus the existing error messages.
  - **Checks:** profile, role and verification checks stay *inside* the core function.
  - **Web wrappers** keep the web-only concerns: FormData parsing, `revalidatePath`, `redirect` (used by `create-live-session.ts`, `update-listing.ts`, `sign-in.ts`, `log-out.ts` [V]).
  - **Tests:** the 33 existing test files that mock `@/lib/supabase/server` keep working because the wrappers still call it [V].
- **Mobile routes** [P] authenticate with the Bearer helper (section F), call the core function and return an allowlisted JSON shape. Full list: `api-contract.md`.
- **Direct Supabase access** [P] is allowed only where RLS or the RPC's own checks already enforce the whole rule *and* no server-side side effect is skipped. Examples: `ship_order`, `complete_order`, scheduled-session insert and all reads. Anything viewers must see live (switching the item, the upcoming list, grading, ending) goes through a route, because only the server can tell the live room.
- **Live updates** [V] come only from the session's live room (`live-rooms/`, `api-contract.md` § Live Room). Mobile uses no Supabase Realtime: no `postgres_changes` and no broadcast channels. Viewer presence is retired; the room counts open connections.
- **Privileged operations stay server-side.**
  - [V] The service-role client is used only in Server Actions and Route Handlers, after their own checks.
  - [P] Cloudflare, Stripe, OpenAI and Google secrets, and the service-role key, never reach the mobile app. Mobile holds only the Supabase URL and anon key and the Stripe publishable key.
- **Some RPCs must not be called directly from mobile** even though they are granted to `authenticated` users:
  - `end_live_session`, `expire_overdue_live_sessions`: skip telling the live room and the Cloudflare cleanup;
  - `create_grading_job`, `cancel_grading_job`, `present_listing`, and writes to `live_session_selected_listings`: skip telling the live room;
  - `create_grading_job_media`: needs the service-role Storage upload first.
  - [V] The grants exist because the web actions call these with the user's client. A direct call only harms the caller's own session, so this is a client convention enforced by lint and review, **not** a security boundary.

**Web-side changes for M1:**
1. `src/lib/supabase/bearer.ts` [V, M1.1].
2. Core-function extraction for the actions listed in `api-contract.md`, under `src/features/*/server/` [V, M1.2–M1.10].
3. The 14 `/api/mobile/*` routes, with shared helpers in `src/lib/api/` [V, M1.11]. Three more came with the live rooms (#15 present, #16 upcoming, #17 viewer counts) [V, 2026-11-19].
4. Grading upload hardening: a unique storage path per attempt, optional `expectedImageNumber`, and resuming processing when a job already has three images (`native-integrations.md` § C) [V, M1.9].
5. A checkout-resume core that the existing `src/app/checkout/[orderId]/page.tsx` also uses. This deliberately fixes a web exposure, see `api-contract.md` § 14 [V, M1.10].
6. Root `tsconfig.json`, `eslint.config.mjs` and `vitest.config.ts` exclude `mobile/**` [P]. Not done yet: `mobile/` has no TypeScript, so nothing needs excluding until M0/M4.

## E. Repository Isolation

[P] `mobile/` is a separate project inside this repository:

- **Its own `package.json` and lockfile; no npm workspaces.**
  - [V] The root uses Next 16.3.0 with `react@^19.2.8` (`package.json`, `package-lock.json`).
  - [P] Expo SDK 56 pins `react@19.2.3` / `react-native@0.85.3`.
  - A shared, hoisted `node_modules` would risk two Reacts, wrong peer resolution and Metro picking up web-only packages. Separate installs remove that class of problem.
- **Independent TypeScript, lint, test and build configuration**, with a separate mobile CI job. [P] The web CI (`.github/workflows/ci.yml`: type-check, lint, test, build) is unaffected [V].
- **Root exclusions.**
  - [V] The root `tsconfig.json` `include` is `**/*.ts` / `**/*.tsx`, and ESLint and Vitest scan the whole repository.
  - [P] Exclude `mobile/**` from all three before mobile adds its first TypeScript file (nothing to exclude today).
- **Metro** [P]:
  - `watchFolders` includes the root `src/`;
  - an `@` → `../src` alias matches the root `@/*` path alias [V];
  - `extraNodeModules` pins `zod`, `libphonenumber-js` and `@supabase/*` to `mobile/node_modules`, at versions matching the root lockfile;
  - hierarchical lookup is disabled, because EAS installs only `mobile/` and root `node_modules` may be absent.
- **Explicit imports** go only through `mobile/src/shared.ts` (section C).

Keeping it in the same repository (rather than a separate one) lets shared types and schemas change atomically with the backend, without publishing packages. That fits a single developer.

## F. Authentication

- **Identity provider.** Supabase Auth remains the identity provider [V]. Accounts, roles (`supplier` / `reseller`, fixed at signup) and `supplier_verification_status` are unchanged (`docs/authentication.md`, `docs/authorization.md`).
- **Sign-in.** [P] Mobile signs in with `supabase.auth.signInWithPassword`, the same call the web `src/features/auth/actions/sign-in.ts` makes server-side [V]. It then loads the profile with `getProfileById`.
  - A missing profile is treated as an error, as on the web.
  - Supplier `Pending` / `Rejected` states get their own screens, mirroring `getPostAuthRoute`.
- **Not on mobile in V1.** Sign-up and password reset stay on the web.
- **Mobile Supabase client** [P]: a dedicated `@supabase/supabase-js` client with persistent session storage (AsyncStorage) and `autoRefreshToken`. It opens no Realtime subscriptions (live updates come from the live room).
- **Calling `/api/mobile/*`** [P]: the app sends `Authorization: Bearer <Supabase access token (JWT)>`.
- **Server validation** [V, M1.1] in `src/lib/supabase/bearer.ts#getBearerContext(request)`, unit-tested in `bearer.test.ts`. Behaviour against a live Supabase Auth server is still [A] (see `testing.md` § 2):
  1. Strictly parse `Bearer <token>`.
  2. Create a **per-request** anon-key client with `global.headers.Authorization` and session persistence and refresh switched off.
  3. Call `auth.getUser(token)`. That request goes to the Supabase Auth server, which rejects expired, invalid and signed-out tokens.
  4. Return `{ supabase, user }` or a 401.
  - [V] In the pinned `@supabase/supabase-js` 2.112.2, such a client sends that token to PostgREST and Storage (`fetchWithAuth` only adds a header when none is present), so **RLS runs as that user**.
  - [V] Its `auth.getUser()` honours the custom header (`hasCustomAuthorizationHeader`).
  - [A] Tests must confirm that the anon key and the service-role key are both rejected as Bearer tokens.
- **Identity source.** User identity comes **only** from the validated token. User, supplier or buyer IDs in request bodies are never trusted; ownership comes from `ctx.user.id` filters plus RLS.
- **Role and verification checks** remain server-side inside the core functions or RPCs. [V] They exist today in each action and in the `SECURITY DEFINER` RPC bodies.
- **Refresh and reauthentication** [P]:
  - supabase-js refreshes the access token in the background.
  - On a 401 from `/api/mobile/*`, the client refreshes the session once and retries the request once.
  - A second 401, or a failed refresh, signs the user out and returns them to sign-in.
  - Signing out on any device revokes that session server-side, so its tokens fail `getUser`.
- **Not part of this design.** OAuth or another identity system [V: none exists in the repository], and CORS (native requests don't use it).

## Repository Facts That Differ From Older Docs

Recorded here so mobile work doesn't inherit them. The code was taken as correct:

- **60-minute cap.** `docs/live-sessions.md` and `claude.md` say it runs from `started_at`. [V] The code runs it from `broadcast_started_at`, with a 3-minute startup window (+2-minute one-time extension) and a 90-second recovery window (`src/features/live-sessions/broadcast-lifecycle.ts`, `record_broadcast_heartbeat` in `supabase/migrations/20261016180000_security_hardening.sql`).
- **Old file paths.**
  - `docs/authentication.md` cites `actions/logout.ts` and `authorization/authorize-route.ts`; [V] the real files are `src/features/auth/actions/log-out.ts` and `src/features/auth/routing/authorize-route.ts`.
  - `docs/architecture.md` and `claude.md` place countries and phone data in `features/orders/data/`; [V] they are in `src/data/countries.ts` and `src/data/phone.ts`.
- **Grades.** `docs/supplier.md` says only grades A/B exist; [V] Grade C exists (`20261008160450_adding_grade_c.sql`).
- **Sign-up page.** `docs/authentication.md` says no `/sign-up` page exists; [V] `src/app/(auth)/sign-up/page.tsx` exists.
- **Realtime publishing.** Older migration comments describe a supplier-owned publish policy on `realtime.messages`; [V] it was dropped in `20261016180000_security_hardening.sql`. Only the server published. Since the live rooms (2026-11-19) the app publishes nothing to Supabase Realtime at all.
- **Stripe Connect** is not implemented anywhere [V]. Payments use platform-level PaymentIntents only.
