# Authentication

How identity and profiles work. For role-based access control and RLS, see `authorization.md` — this document is specifically about establishing *who someone is*, not what they're allowed to do.

## Identity vs. Profile — a Deliberate Two-Step Model

Supabase Auth (`auth.users`) is identity. `public.users` is the application's own profile row, kept 1:1 with Auth via a database trigger (`handle_new_user()`, fires `AFTER INSERT ON auth.users`). **A valid Auth session does not guarantee a profile row exists.** The canonical helper, `getCurrentUserProfile()` (`features/auth/server/get-current-user-profile.ts`), performs this as two distinct steps on purpose — fetch the Auth user, then separately look up the profile — and returns `null` (not a thrown error) if either step comes up empty. Always use this helper rather than re-implementing the lookup; every other part of the app relies on its exact null-safety behavior.

## Signup

Role is chosen at signup (via `raw_user_meta_data`) and is **permanent** — there is no role-switching capability anywhere in the domain, and the UI must never imply one exists (a role "switch" was found in an early design draft and deliberately replaced with a static, non-interactive badge — see `ui-architecture.md`).

`handle_new_user()` also sets the initial `supplier_verification_status`: a new supplier starts `Pending`; a new reseller stays `NotApplied`. See the domain-model doc's flagged discrepancy regarding the exact stored role value/casing before writing code that branches on it directly.

`display_name` is required at the application/Zod layer at signup (1–80 characters), though the column itself is nullable at the DB level (pre-existing rows could theoretically lack one; UI falls back to a role label like "Buyer" where display name might be absent).

## Sign-in / Sign-out

Standard Supabase Auth email/password. Sign-out is a single Server Action (`features/auth/actions/logout.ts`), reused directly wherever a sign-out control is needed (the standalone `LogoutButton` component, and the app shell's `UserMenu` dropdown item) — never re-implemented per call site, even when the visual treatment differs.

## Route Protection

Enforced by a Proxy + `authorizeRoute()` (`features/auth/authorization/authorize-route.ts`), which runs **before** a protected page renders. This is what guarantees, for example, that a request can only ever reach `/supplier/*` if the authenticated user's profile role is `supplier` — a guarantee the application shell (`AppShell`) explicitly relies on rather than re-deriving (see `authorization.md` and `ui-architecture.md`).

## Two Ways a Session Is Checked

- **Locally, on the hot paths** — `getSessionUserId()` (`lib/supabase/session-user.ts`, which calls `supabase.auth.getClaims()`). Used by the Proxy (`lib/supabase/middleware.ts`), `getCurrentUserProfile()`, and the supplier heartbeat route: code that runs on almost every request. It still refreshes an expired access token and rewrites the cookies, but it verifies the token's signature against the project's public signing keys instead of calling Supabase Auth. The keys are kept by `session-user.ts` itself and passed to `getClaims({ keys })` (2026-11-20, after a load test where supabase-js's own key fetch, which has no timeout and no sharing, hung every signed-in page view while Supabase was slow): one fetch at a time per process with a 3 s timeout, refreshed in the background every 10 minutes while the current keys stay in use, and after a failure the last keys are kept for 30 s before retrying (2 s if none have loaded yet, during which requests count as signed out rather than hanging). While the project signs tokens with a symmetric (legacy) key, `getClaims()` can't verify locally and falls back to asking Supabase Auth, so behaviour is unchanged until the project's asymmetric signing keys are turned on.
- **With Supabase Auth, everywhere else** — `supabase.auth.getUser()`. Kept on every action that moves money or changes state: purchase, payment resumption, shipping, completing orders, reviews, listings, going live, presenting, grading, profile and password changes.

The trade-off of the local check: a session revoked on the Auth server (signed out on another device, user deleted) stays usable on those hot paths until its access token expires — 1 hour by default; keep the real project at 1 hour. The database still sees every request's token, so RLS and RPC checks are unaffected. Suspended accounts are a separate, open gap (see Known Gaps).

Post-authentication redirect destination (where a user lands right after signing in) is resolved by `features/auth/routing/get-post-auth-route.ts` — a single, small, role-aware function, not scattered per-page redirect logic.

## Known Gaps (do not assume these are solved)

- A `suspended` or `deactivated` account (`public.users.status`) is only hidden from the supplier directory and rating summaries. Nothing stops it signing in, buying, listing or going live.

- No `/sign-up` page currently exists as a real, reachable route in this codebase's own history — the `SignUpForm` component exists, but no page has been confirmed to render it. Verify this directly before assuming sign-up is reachable.
- Neither `/supplier` nor `/reseller`'s own home page has any in-app navigation beyond what the shared app shell now provides (see `ui-architecture.md`) — before the shell existed, these were dead-end pages reachable only by typing a URL.