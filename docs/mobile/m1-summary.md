# M1 Summary: Mobile Backend

What M1 built, where it lives, and why it's shaped this way. Read this first; the details are in `architecture.md` and `api-contract.md`.

## The goal

Let the future mobile app use VintAI **without a second backend**. The web app already held every business rule (who can go live, how payments work, how grading runs). M1 makes those same rules callable from a phone, without copying them.

## The problem M1 solved

The web app runs its logic in **Server Actions** and signs users in with **cookies**. A native app can't call Server Actions, and it doesn't use cookies. So mobile needed its own way in to the *same* logic.

## The design in one picture

```text
Web page/form ──cookies──▶ Server Action ─┐
                                          ├─▶ shared core function ─▶ Supabase / Cloudflare / Stripe / OpenAI
Mobile app ──Bearer token──▶ /api/mobile ─┘
```

Each operation's logic was moved **once** into a "core" function. The web (Server Action) and mobile (API route) are now just two thin doors into the same core. Changing a rule in a core changes it for both.

## The three building blocks

**1. Bearer auth helper:** `src/lib/supabase/bearer.ts` (M1.1)
Reads `Authorization: Bearer <token>` (the user's Supabase login token), checks it with Supabase Auth, and returns a database client that acts *as that user*, so the database's row-level security (RLS) still applies. The web's cookie login is untouched.

**2. Shared cores:** `src/features/<feature>/server/*-core.ts` (M1.2–M1.10)
The business logic, moved out of the Server Actions unchanged. They sit in each feature's own `server/` folder, next to that feature's actions and queries, matching the repo's existing feature-based layout.

| Feature | Cores |
|---|---|
| `live-sessions/server/` | go live, start, publishing credentials, heartbeat, startup extension, timing, end, expire, start grading |
| `grading-jobs/server/` | image upload, run grading, cancel grading |
| `orders/server/` | Buy Now, resume payment |

**3. Mobile API routes:** `src/app/api/mobile/**/route.ts` (M1.11)
14 thin routes. Each one: checks the token → checks the id/body shape → calls one core → returns only the allowed fields with `Cache-Control: no-store`. Shared plumbing (error format, no-store, id checks) is in `src/lib/api/mobile-route.ts`.

## Where each route is, and why

Routes are grouped by **what they act on**, so the URL reads like the thing it changes.

| Route | What it does |
|---|---|
| `POST /api/mobile/live-sessions` | Go live now |
| `POST …/live-sessions/:id/start` | Start a scheduled session |
| `POST …/:id/publish-credentials` | Get the WHIP URL to broadcast to |
| `POST …/:id/heartbeat` | "Still broadcasting" ping every 15 s (5 s until 2026-11-18) |
| `POST …/:id/startup-extension` | One-time +2 min to start broadcasting |
| `GET  …/:id/timing` | Deadlines + server clock |
| `POST …/:id/end` | End the session |
| `POST …/:id/expire` | Close an overdue session |
| `GET  …/:id/playback` | WHEP URL for viewers (**public**, like the web watch page) |
| `POST …/:id/grading-jobs` | Start AI grading on the shown item |
| `POST /api/mobile/grading-jobs/:id/media` | Upload one of the 3 grading photos |
| `POST /api/mobile/grading-jobs/:id/cancel` | Cancel grading |
| `POST /api/mobile/orders` | Buy Now |
| `GET  /api/mobile/orders/:id/payment` | Resume an unfinished payment |

**Added after M1, with the live rooms (2026-11-19):** `POST …/:id/present` (switch the item), `POST`/`DELETE …/:id/upcoming/:listingId` (upcoming list) and `GET /api/mobile/live-sessions/viewer-counts` (public). Playback now also returns the session's live-room address: one WebSocket for everything a viewer sees change. Switching and the upcoming list moved from direct Supabase to routes because only the server can tell the room. Details: `api-contract.md` #15–17 and § Live Room.

Creating a grading job lives under `live-sessions/:id/` because a job is always for the session's current item. Once a job exists, it's addressed by its own id under `grading-jobs/:id/`.

## Things changed on purpose (not just moved)

- **Checkout security fix (M1.10).** The web checkout page let a listing's *supplier* see the buyer's payment secret. Payment resumption now checks "is this the buyer?" explicitly. This protects the web page and mobile alike.
- **Safer grading uploads (M1.9).** Each upload attempt gets its own file name, so a dropped connection can't block a retry. Mobile can also say "this is photo #2", so a retry never records the same photo twice.
- **Go live returns the new session id (M1.7),** which mobile needs. The web still sees the same result it always did.

## What M1 did not do

- No mobile app code yet. That starts after **M0** (proving the native libraries build on real phones).
- No database, permission or Stripe changes.
- Didn't fix the separately tracked **listings permission gap** (still open, blocks release). The **Payment Failed** fix was done separately; it still needs a live Stripe test.

## How it was verified (M1.12)

Every route was checked against the contract. Every change has tests: **1,364 tests pass**, along with the type-check, lint and production build. Old web tests passed unchanged, which shows the web still behaves as before. Still to check on staging: real Supabase token edge cases, the hosting time and upload-size limits, and Stripe payment-method settings.

## Milestone map

| Step | What |
|---|---|
| M1.1 | Bearer auth helper |
| M1.2–M1.8 | Cores: heartbeat, startup extension, timing, end, expire, go-live/start/WHIP, grading create/cancel |
| M1.9 | Grading upload pipeline + retry safety |
| M1.10 | Buy Now + buyer-only payment resume (security fix) |
| M1.11 | The 14 `/api/mobile/*` routes |
| M1.12 | Full verification |
