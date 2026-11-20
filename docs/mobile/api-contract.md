# Mobile API Contract

The server interface for the mobile app: 17 route handlers under `/api/mobile/*`, the session's **live room** (one WebSocket per watched session, § Live Room), plus the operations mobile performs directly against Supabase. **All 17 routes are implemented**: #1–14 in M1.11, #15–17 with the live rooms (2026-11-19), in `src/app/api/mobile/**/route.ts`, as thin wrappers over the shared cores extracted in M1.2–M1.10, with route tests in `src/features/*/validation/mobile-*-routes.test.ts`. Endpoint sections are tagged [V] for that reason. Mobile *client* behaviour described here (retries, polling) is still [P] until the app exists.

Tags: **[V]** verified against the repository · **[P]** approved plan · **[A]** assumption still to validate.

## Conventions (all `/api/mobile/*` routes) [V]

- **Runtime and format:** Node.js runtime Route Handlers in `src/app/api/mobile/**/route.ts`. JSON in and out, except media upload (multipart).
- **Authentication:** `Authorization: Bearer <Supabase access token>`, validated by `getBearerContext(request)` in `src/lib/supabase/bearer.ts` (see `architecture.md` § F). The public routes are #9, playback, and #17, viewer counts.
  - User identity comes only from the validated token. Body or query user IDs are ignored.
- **Authorization:** role, verification and ownership checks live in the shared core functions or the RPCs, never in the route.
  - Ownership queries filter on `ctx.user.id` explicitly, not on RLS alone. [V] Some tables have more than one SELECT policy (e.g. `orders_select_buyer` *and* `orders_select_supplier`).
- **Errors:** `{ "error": { "code": string, "message": string } }`. Messages reuse the existing action error strings [V].

  | Status | `code` | Meaning |
  |---|---|---|
  | 400 | `invalid` | Body/params fail Zod or the route's own checks |
  | 401 | `unauthenticated` | Missing, malformed, expired or revoked token |
  | 403 | `forbidden` | Wrong role, or supplier not `Verified` |
  | 404 | `not_found` | Missing **or not owned**. Never reveals which, matching `docs/authorization.md` |
  | 409 | `conflict` | Wrong state for the operation (not Live, not Pending, already in progress …) |
  | 502 | `upstream` | Cloudflare / Stripe / OpenAI / Storage failure |
  | 500 | `internal` | Unexpected failure (details logged server-side only) |

  - **Exceptions:** the heartbeat route (#4) keeps the web heartbeat's own bodies, `{ active, recorded, … }`, and also uses 503 for a transient failure. The playback route (#9) returns the web's `LivePlaybackInfo` body, plus `roomUrl`.
  - **How codes are chosen:** the cores return the existing web error strings, not codes. Each route maps them with an explicit table, `ErrorTable` in `src/lib/api/mobile-route.ts`, and the route tests pin every mapping. Shared helpers in the same file add the envelope, `no-store`, UUID path-id checks (bad id → 400) and JSON-body checks.

- **Caching:** every response sends `Cache-Control: no-store`.
- **Allowlisted serialization:** each route builds its response from an explicit field list. It never spreads a core result or provider object.
  - Tests assert that no `rtmp*` field and no unlisted PaymentIntent field can appear.
- **Sensitive values:** the WHIP publish URL and Stripe client secrets are returned only as specified below. They are **never logged** (server or app) or persisted by the app; mobile keeps them in memory only.
  - Server logs may contain IDs (session, order, PaymentIntent, Cloudflare live-input UID), as existing code already does [V], but no request or response bodies.

## Live Sessions

### 1. `POST /api/mobile/live-sessions`: go live now [V]

| | |
|---|---|
| Purpose | Create a session directly in `Live` and its Cloudflare live input |
| Reuses | `goLiveNow` in `src/features/live-sessions/actions/go-live-now.ts` → `go-live-now-core.ts` |
| Auth | Bearer; supplier; `Verified`; at least one `Published` listing (`hasPublishedListing`) [V] |
| Body | `{ "title": string }` (`goLiveNowSchema`: trimmed, 1–200 chars [V]) |
| Response 201 | `{ "sessionId": string }` |
| Errors | 400 title · 403 role/verification/no Published listing · 502 Cloudflare create failed · 500 insert failed (live input deleted best-effort [V]) |
| Secrets | Service role (insert of `status`/`cloudflare_stream_id`) + Cloudflare API token |

- **RTMP keys are never returned.** The core function returns `{ sessionId, ingest }` for the web wrapper, which still shows the RTMP details today [V]. The mobile route returns only `sessionId`.
- **Why the core returns `sessionId`:** the existing insert doesn't select the id [V]. The core adds `.select('id')`; `LiveIngestResult` and `CreateLiveSessionResult` stay unchanged.
  - [V] `CreateLiveSessionResult` is also `presentListing`'s return type, so it must not be changed.

### 2. `POST /api/mobile/live-sessions/:id/start`: start a scheduled session [V]

| | |
|---|---|
| Reuses | `startLiveSession` (`actions/start-live-session.ts`) → `start-live-session-core.ts` |
| Auth | Bearer; `Verified` supplier owner; at least one `Published` listing |
| State | Session `Scheduled` and `scheduled_start_at` within the 12-hour grace window [V] |
| Response 200 | `{ "sessionId": string }` |
| Errors | 404 not found / not owned · 409 not `Scheduled` / outside window · 403 · 502 Cloudflare |
| Secrets | Service role + Cloudflare. The new live input is deleted if the conditional update fails [V] |

### 3. `POST /api/mobile/live-sessions/:id/publish-credentials`: WHIP URL [V]

| | |
|---|---|
| Purpose | Fetch the WHIP publish URL for the first connect **and every reconnect** |
| Reuses | `getBroadcastConnectionInfo` (`queries/get-broadcast-connection-info.ts`, `'use server'`) → `broadcast-connection-core.ts` |
| Auth | Bearer; `Verified` supplier; explicit owner filter; session `Live` [V] |
| Response 200 | `{ "whipUrl": string }` |
| Errors | 404 not found / not owned / not Live · 409 no live input · 502 Cloudflare |
| Secrets | Cloudflare API token (the URL is fetched from the live input on each call) |

- It is a POST so the response is never cached by an intermediary.
- The WHIP URL is a publish credential. It goes **only** to the verified owner of a Live session, and is never logged or stored.

### 4. `POST /api/mobile/live-sessions/:id/heartbeat`: broadcast heartbeat [V]

| | |
|---|---|
| Reuses | The body of the existing `src/app/api/live-sessions/[sessionId]/broadcast-heartbeat/route.ts` (cookie-authenticated) → `record-heartbeat-core.ts`; the existing route also uses it |
| Auth | Bearer. Enforced by `record_broadcast_heartbeat` (`SECURITY DEFINER`): owner, `Verified`, `Live`, within the startup deadline or 60 min since `broadcast_started_at`, and last heartbeat under 105 s ago [V] |
| Response 200 | `{ "active": true, "recorded": true, "broadcastStartedAt", "broadcastLastSeenAt", "serverNow" }` (same shape as the existing route [V]) |
| Errors | 401 · 409 `{ "active": false }`: the session is over, so the client must stop and must not resume · 503 `{ "active": true, "recorded": false }`: transient, so keep trying |

- **When the client may send heartbeats:** only when every condition in `native-integrations.md` § B holds.
- **First accepted heartbeat:** the RPC sets `broadcast_started_at` [V].

### 5. `POST /api/mobile/live-sessions/:id/startup-extension` [V]

| | |
|---|---|
| Purpose | Use the one-time 2-minute extension of the 3-minute startup window |
| Reuses | `extendBroadcastStartup` (`actions/extend-broadcast-startup.ts`) → `extend-startup-core.ts` |
| Auth | Bearer; `Verified` supplier owner; enforced again by `extend_broadcast_startup` [V] |
| Response 200 | `{ "success": true, "state": StartupTimingState }`. `StartupTimingState` = `{ status, startedAt, broadcastStartedAt, startupExtendedAt, serverNow }` [V] |
| Errors | 409 `{ "error", "success": false, "reason": "already_extended" \| "broadcasting" \| "expired" \| "not_live", "state" }` (authoritative state read back [V]) · 403 not a verified supplier · 404 session missing or not owned · 500 RPC error |

- This is an endpoint rather than a direct RPC call so mobile receives `serverNow` and the authoritative read-back, exactly as the web workspace does.

### 6. `GET /api/mobile/live-sessions/:id/timing` [V]

| | |
|---|---|
| Purpose | Supply the server clock and lifecycle timestamps the web workspace gets from its server-rendered page [V: `serverNow` prop in `present/page.tsx`]. Used on workspace open and on relaunch after the app was killed |
| Reuses | New `session-timing-core.ts` (owner-filtered read of `live_sessions`) |
| Auth | Bearer; owner |
| Response 200 | `{ "status", "startedAt", "broadcastStartedAt", "broadcastLastSeenAt", "startupExtendedAt", "endedAt", "serverNow" }` |
| Errors | 404 not found / not owned |

### 7. `POST /api/mobile/live-sessions/:id/end` [V]

| | |
|---|---|
| Reuses | `endLiveSession` (`actions/end-live-session.ts`) → `end-live-session-core.ts` |
| Auth | Bearer; `Verified` supplier owner; `end_live_session` enforces owner + `Live` [V] |
| Effects | Atomically ends the session and its active presentation; then tells the session's live room (`session_ended`; the room closes every viewer with 4000); then deletes the Cloudflare live input (best-effort) [V] |
| Response 200 | `{ "ended": true, "cloudflareCleanupWarning"?: string }` |
| Errors | 404 not found, not owned or not `Live` (one message, as today [V]) · 403 · 500 RPC error |
| Secrets | Live-room publish secret + Cloudflare |

- Mobile must **never** call the `end_live_session` RPC directly; that skips telling viewers and the cleanup.
- Before calling this, the app closes its WHIP connection (best-effort `DELETE` on the WHIP resource URL).

### 8. `POST /api/mobile/live-sessions/:id/expire` [V]

| | |
|---|---|
| Purpose | Apply an overdue expiry immediately (supplier countdown reached zero, or relaunch found the session past its deadline) |
| Reuses | `expireLiveSessionIfDue` (`actions/expire-live-session.ts`) → `expire-live-session-core.ts` |
| Auth | Bearer; any signed-in user, same as the web [V]. `expire_overdue_live_sessions` only expires a session that is genuinely past a deadline, by server time [V] |
| Effects | Same cascade as #7 when the RPC actually expired the session |
| Response 200 | `{ "expired": boolean }` |
| Secrets | Live-room publish secret + Cloudflare |

### 9. `GET /api/mobile/live-sessions/:id/playback`: WHEP URL, public [V]

| | |
|---|---|
| Reuses | `getPublicLivePlaybackInfo(supabase, sessionId)` in `queries/get-public-live-playback-info.ts`. It is already a plain function taking a client [V], so **no extraction** |
| Auth | **None**, matching the public web watch page `src/app/live/[sessionId]/watch/page.tsx` [V]. Always called with an anon client; any `Authorization` header is ignored. Access follows `live_sessions_select_public` (status `Scheduled`/`Live`) [V] |
| Response | 200 `{ "status": "ready", "webRtcPlaybackUrl": string, "roomUrl": string \| null }`. `roomUrl` is the session's live room, `wss://…/rooms/:id` (§ Live Room); `null` when live rooms are switched off on the server. Otherwise the same `LivePlaybackInfo` body `{ "status" }`: 404 `not_found` · 409 `ended` / `no_stream_id` · 502 `cloudflare_error` [V] |
| Secrets | Cloudflare API token, only for sessions started before 2026-11-16 (see below) |

- The WHEP URL is deliberately public [V: code comment], like the web; so is the room address.
- Call it **once per watch**, when the viewer opens the session, not while watching: the room delivers everything after that. The URL is read from `live_sessions.webrtc_playback_url`, saved at go-live, so a call no longer reaches the Cloudflare API [V]. Sessions started before the column existed fall back to one Cloudflare lookup.

### 15. `POST /api/mobile/live-sessions/:id/present`: switch the item on screen [V]

| | |
|---|---|
| Reuses | `presentListing` (`presentations/actions/present-listing.ts`) → `presentations/server/present-listing-core.ts` |
| Auth | Bearer; `Verified` supplier; `present_listing` (`SECURITY DEFINER`) enforces owner, `Live`, the deadline and that the listing is presentable, and switches atomically [V] |
| Body | `{ "listingId": string }` (UUID) |
| Effects | Switches the presentation; then refreshes the cached browsing pages; then tells the session's live room (the item, its public details and the upcoming list, in one message) [V] |
| Response 200 | `{ "presentationId": string \| null }` |
| Errors | 400 bad `listingId` · 403 role / not `Verified` · 409 refused by the RPC: not owned, not `Live`, past the deadline or not presentable (one message, never which) [V] |
| Secrets | Live-room publish secret |

- Mobile must **never** call `present_listing` directly: viewers would not see the switch (since the live rooms, there is no `postgres_changes` path).

### 16. `POST` / `DELETE /api/mobile/live-sessions/:id/upcoming/:listingId`: upcoming listings [V]

| | |
|---|---|
| Reuses | `selectListingForLiveSession` / `deselectListingForLiveSession` (`actions/select-listing-for-live-session.ts`) → `server/upcoming-selection-core.ts` |
| Auth | Bearer. RLS is the check: `live_session_selected_listings_insert_own` (session and listing ownership; listing `Published`/`OutOfStock`) and `..._delete_own` [V] |
| Effects | Adds or removes the row; then tells the session's live room the new upcoming list [V] |
| Response | `POST` 201 `{ "selected": true }` · `DELETE` 200 `{ "selected": false }`, also when nothing was selected (nothing to remove) |
| Errors | 400 bad ids · `POST` 409 not yours, not eligible or already selected (one message) · `DELETE` 500 retryable [V] |
| Secrets | Live-room publish secret |

- Mobile must **never** write `live_session_selected_listings` directly: viewers' upcoming lists would not update.
- Reading the selection for the supplier's own screen stays a direct query (§ Direct Supabase Operations).

### 17. `GET /api/mobile/live-sessions/viewer-counts?ids=…`: counts for discovery cards, public [V]

| | |
|---|---|
| Reuses | `getCachedRoomViewerCounts` (`queries/cached.ts`), the same cache the web discovery pages use |
| Auth | **None**, like the web discovery pages |
| Query | `ids`: 1–100 comma-separated session ids |
| Response 200 | `{ "counts": { [sessionId]: number } }`. A session with no count (live rooms off or unreachable, unknown id) is missing: show no count |
| Errors | 400 no ids, more than 100, or one that isn't a UUID |

- Counts are shared by every caller for up to a minute, so refreshing a list never wakes the rooms. For a session the viewer is watching, use the room's own count instead.

## Live Room (one WebSocket per watched session) [V]

Everything a viewer sees change during a session comes from the session's live room: one Cloudflare Durable Object per session in the `live-rooms/` Worker. The server tells the room when something happens (#7, #8, #10, #12, #15, #16 and the grading pipeline); the room keeps the latest state and sends it to every connection. The protocol is defined in `live-rooms/src/protocol.ts`; `live-rooms/README.md` explains the design. The web watch page's client (`features/live-sessions/hooks/use-live-room.ts`, with `live-room-payloads.ts`) is the reference implementation.

**Connecting.** Open a WebSocket to `roomUrl` from #9. It is public: no token; the app server alone can publish. A native client sends no `Origin` header, which the room accepts (browsers always send one, which the Worker checks against its allowed origins). The supplier's own broadcast screen appends `?observer=1`: it gets the same messages, can see the count, and is **not counted**.

**Messages** (JSON text, room → client only; anything the client sends other than the keep-alive is refused with close code 4002):

| `type` | When | Fields |
|---|---|---|
| `snapshot` | First message on every connection | `protocol` (currently `1`), `version`, `state`, `viewerCount` |
| `update` | After every event | `version`, `state`, `viewerCount` |
| `count` | At most once a minute, only when the count changed | `viewerCount` |

`state` is always the **whole** current state, so the client replaces what it shows; it never applies differences or calls the server to catch up:

- `presentation`: `{ presentationId, listingId, listing }` or `null`. `listing` holds the public fields shown on the watch page (`id`, `title`, `description`, `brand`, `category`, `pieces_per_bale`, `price`, `available_quantity`, `declared_grade`, `status`, `created_at`, `supplier_display_name`), or `null` if the listing is no longer public. Listing images are read separately (public Storage URLs), as on the web.
- `upcoming`: a list of `{ id, title, brand, category, price, declared_grade }`.
- `grading`: `null`, `{ status: "started", presentationId }`, or `{ status: "result", presentationId, gradingJobId, result }`. `result` has the `grading_result` fields (`status`, `observed_grade`, `assessment_status`, `confidence`, `assessment`, `defects_found`, `uncertainty_reason`, `verification_result`, `verification_reason`, `failure_reason`). Show it only when `presentationId` matches the item on screen, and show nothing for `status: "Cancelled"`.
- `ended`: `true` once the session has ended.

Treat malformed fields as absent, as the web does (zod checks in `live-room-payloads.ts`). A message with a `protocol` the app doesn't know means the app is out of date.

**Keep-alive.** Send the text `ping` every 30 s while connected; the room answers `pong` without waking up. It keeps idle connections open through mobile networks and proxies.

**Reconnecting.** A room restart (Cloudflare restarts rooms now and then, for example on every Worker deploy) drops all its viewers at once, so they must not all come back at once. On any close other than the ones below: the **first** retry waits a uniformly random time between 0 and `clamp(lastViewerCount / 500, 1, 30)` seconds, so a room gets back about 500 viewers a second whatever its size (10,000 viewers → spread over 20 s). Later retries wait `min(30 s, max(that window, 1 s × 2^attempt))` ±50 %. Reset `attempt` only after a connection has stayed open for 60 s, so a room that drops everyone again straight away isn't rushed again. `reconnectDelay` in `use-live-room.ts` is the reference. Also reconnect when the app returns to the foreground or the network changes, if the socket is gone. The first message brings the client fully up to date.

**Close codes:** `4000` session ended: show the ended state, don't reconnect · `4001` room full: show a message and retry after about a minute (the web waits 60 s plus jitter) · `4002` the client sent something other than `ping`: a bug.

**What the live room replaces.** The watch screen makes no other calls while watching: no `postgres_changes`, no Realtime broadcast channel, no viewer-presence or count RPCs (revoked in `20261119120000_retire_viewer_presence_rpcs.sql`), and no polling. The app reloads data only when the viewer acts (Buy Now, opening a listing).

**Known limit.** When the pg_cron sweep expires a session and the supplier's app is gone, no server code runs, so the room isn't told (`docs/live-sessions.md`). A viewer still connected sees the video stop; reload the session (for example #9, which then returns `ended`) when the video has been gone for longer than the recovery window.

## AI Grading

The grading backend is reused unchanged except for the upload hardening in #11 [P]. The flow and the reasons behind it are in `native-integrations.md` § C and `docs/grading.md`.

### 10. `POST /api/mobile/live-sessions/:id/grading-jobs` [V]

| | |
|---|---|
| Reuses | `startLiveGradingJob` (`actions/start-live-grading-job.ts`) → `start-grading-core.ts` |
| Auth | Bearer; `Verified` supplier; `create_grading_job` enforces ownership and `Live` [V] |
| State | An active presentation exists; at most one Pending/Processing job per presentation (unique index `grading_jobs_one_active_per_presentation` [V]) |
| Effects | Creates the job, then tells the session's live room (`grading` started) [V] |
| Response 201 | `{ "gradingJobId": string, "presentationId": string }` |
| Errors | 403 · 409 no active presentation / already in progress / refused by the RPC · 500 no job id returned. A session the caller doesn't own is **409, not 404**: the core reports every `create_grading_job` refusal (not owned, not `Live`, past the cap, no presentation) as one message [V] |

### 11. `POST /api/mobile/grading-jobs/:id/media` [V]

| | |
|---|---|
| Reuses | `captureGradingJobMedia` (`grading-jobs/actions/capture-grading-job-media.ts`) → `capture-media-core.ts` |
| Auth | Bearer; `Verified` supplier; job visible through RLS (`grading_jobs_select_own`); `create_grading_job_media` re-checks ownership [V] |
| Body | `multipart/form-data`: `file` (JPEG/PNG/WebP, ≤ 5 MB, `captureGradingMediaSchema` [V]); `expectedImageNumber` (1–3, **new, sent by mobile**; the web omits it) |
| State | Job `Pending` |
| Response 200 | `{ "imageNumber": 1-3, "complete": boolean, "alreadyRecorded"?: true, "grading"?: GradingJobResult }` |
| Errors | 400 file (type, size, missing) or invalid `expectedImageNumber` · 403 · 404 · 409 not Pending (poll the result instead) · 409 out of sequence, as `{ "error": { "code": "conflict", … }, "currentCount" }` · 502 Storage upload failed · 500 recording failed. `grading` is serialized field by field (`src/lib/api/serialize-grading.ts`) [V] |
| Secrets | Service role (Storage upload; the bucket has no client insert policy [V]) + OpenAI (third image) |

**Upload hardening (done in M1.9) [V]**, the smallest set of changes that makes retries safe (reasons in `native-integrations.md` § C):

1. **Storage path per attempt:** `${jobId}/${n}-${uuid}.${ext}`, replacing today's fixed `${jobId}/${n}.${ext}` [V].
2. **If `expectedImageNumber` is already recorded:** return `alreadyRecorded`, no upload.
   **If it isn't the next number:** 409 with the current count.
3. **If the job is `Pending` with three images:** run `processGradingJob` instead of returning "max 3" (resume).
4. **The third image still runs grading synchronously** [V]. If the response is lost or times out, the app polls `getGradingJobResult` directly. RLS lets the supplier read their own jobs [V].

### 12. `POST /api/mobile/grading-jobs/:id/cancel` [V]

| | |
|---|---|
| Reuses | `cancelGradingJob` (`grading-jobs/actions/cancel-grading-job.ts`) → `cancel-grading-core.ts` |
| Auth | Bearer; `Verified` supplier; `cancel_grading_job` enforces ownership [V] |
| State | Job `Pending` or `Processing` [V] |
| Effects | Cancels the job, then sends the result to the live room so viewers leave "Verifying…" [V] |
| Response 200 | `{ "success": true }` |
| Errors | 409 `{ "error", "alreadyFinished": true }` · 403 · 500 retryable. A job the caller doesn't own is **500, not 404**: the core reports every other `cancel_grading_job` refusal and transient failures as one retryable message [V] |

## Orders and Checkout

### 13. `POST /api/mobile/orders`: Buy Now [V]

| | |
|---|---|
| Reuses | `initiatePurchase` (`orders/actions/initiate-purchase.ts`) → `initiate-purchase-core.ts` |
| Auth | Bearer; reseller [V] |
| Body | `{ "listingId": string, "quantity": integer > 0, "shipping": ShippingInput }`. `shippingSchema` re-validates server-side, including country-aware phone checks and E.164 normalisation [V] |
| Effects | Price, title and stock read from the database (never from the client); Google address recognition (informational only, never blocks); manual-capture PaymentIntent in GBP; `Pending` order with an immutable shipping snapshot (service role) [V] |
| Response 201 | `{ "orderId": string, "clientSecret": string, "addressRecognized": boolean \| null }` |
| Errors | 403 not a reseller · 400 quantity/shipping · 409 listing unavailable / not enough stock · 502 Stripe · 500 order insert failed (PaymentIntent cancelled [V]) |
| Secrets | Service role + Stripe secret key + Google Maps key |

- Inventory is **not** reserved here. The Stripe webhook claims it atomically at authorization time, then captures or cancels [V] (`docs/payments.md`).

### 14. `GET /api/mobile/orders/:id/payment`: checkout resume [V]

| | |
|---|---|
| Purpose | Let a reseller resume payment for their own `Pending` order (e.g. after closing PaymentSheet or the app) |
| Reuses | New `src/features/orders/server/get-resumable-payment.ts`, also used by the web `src/app/checkout/[orderId]/page.tsx` |
| Response 200 | `{ "orderStatus", "resumable": boolean, "clientSecret"?: string, "amount": integer, "currency": "gbp" }`. `clientSecret` is present only when `resumable` |
| Errors | 401 · 400 bad id · 404 missing, not the buyer's, or PaymentIntent mismatch · 502 Stripe unreachable [V] |

**Why this needs explicit checks [V].** Today the web page loads the order with `getOwnedOrder`. That query relies on RLS alone, and RLS also lets the **listing's supplier** read the order (`orders_select_supplier`). `/checkout` isn't covered by route protection. So a supplier can open a buyer's Pending checkout and receive the PaymentIntent client secret. That was fixed in M1.10: the shared core closes this for both clients, and the web page now 404s for anyone but the buyer [V].

**Checks, in order [V] (M1.10):**

1. A valid Bearer token, and the profile role is `reseller`.
2. Load the order with `.eq('id', id).eq('buyer_id', ctx.user.id)`. Missing and not-owned both return **404**.
3. If `orderStatus !== 'Pending'`, return `{ orderStatus, resumable: false }` with **no secret**.
4. Retrieve the PaymentIntent (`order.stripe_payment_intent_id`, server-side) and require all of the following. Otherwise return 404 and log the order ID only.
   - `metadata.buyerId === ctx.user.id`
   - `metadata.listingId === order.listing_id` (both set by `initiatePurchase` [V])
   - `amount === toStripeAmount(order.total_price)`
   - `currency === 'gbp'`
   - `capture_method === 'manual'`
5. **Return `clientSecret` only** if the PaymentIntent status is `requires_payment_method`, `requires_confirmation` or `requires_action` **and no payment attempt on it has failed**: `latest_charge` and `last_payment_error` are both null. A declined PaymentIntent returns to `requires_payment_method`, so the status alone can't tell "never attempted" from "declined". Stripe documents `latest_charge` as null until confirmation is attempted; `last_payment_error` covers failures that create no charge. A failed attempt returns `{ orderStatus: 'Pending', resumable: false }` with no secret, even before the `payment_failed` webhook marks the order `Payment Failed`. The app keeps polling until it does, then sends the buyer to a new checkout. A failed checkout is never resumed.
6. If it is `requires_capture` / `processing`, return `{ resumable: false }`; the app polls the order status (the webhook decides the outcome). If it is `succeeded` / `canceled`, return `{ resumable: false }` plus the current order status.
7. `no-store`; never log the secret; send no other PaymentIntent fields.

## Direct Supabase Operations (no endpoint) [P]

Allowed because RLS or the RPC's own checks enforce the full rule, and the web action wrapping them adds only early-rejection checks and `revalidatePath` (no room, cache or provider side effects) [V]:

| Operation | Mechanism | Enforced by [V] |
|---|---|---|
| Profile, listings, orders, sessions, presentations, the supplier's own upcoming selection and grading results | Shared queries (`architecture.md` § C) | `*_select_*` RLS policies |
| Create a scheduled session | `insert` (`supplier_id`, `title`, `scheduled_start_at`, `scheduled_time_zone`) + `.select('id')`, validated client-side with `createLiveSessionSchema` | Column-level insert grant; `live_sessions_insert_own` requires a `Verified` owner |
| Mark shipped | `rpc('ship_order')` | Supplier ownership through the listing join; `Paid` → `Shipped` only |
| Mark received | `rpc('complete_order')` | Buyer; `Shipped` → `Completed` only |
| Order status polling | `select status from orders` | `orders_select_buyer` |

**Never called directly from mobile:** `end_live_session`, `expire_overdue_live_sessions`, `create_grading_job`, `cancel_grading_job`, `create_grading_job_media`, `present_listing`, and writes to `live_session_selected_listings`. They are allowed for `authenticated` users [V] but skip required server-side side effects (telling the live room, Cloudflare cleanup, Storage).

**No Supabase Realtime.** Mobile subscribes to no Realtime channel or `postgres_changes`: live updates come only from the live room (§ Live Room). Viewer presence is gone; its RPCs are revoked. This is a client convention, not a security boundary (`architecture.md` § D).

## Summary: Core Function vs Direct

| Via shared core function + `/api/mobile/*` (M1) | Direct Supabase |
|---|---|
| go live, start, publish credentials, heartbeat, startup extension, timing, end, expire, start grading, grading media, cancel grading, present, upcoming add/remove, Buy Now, checkout resume (playback and viewer counts reuse existing plain functions) | reads, scheduled-session insert, `ship_order`, `complete_order`, order-status polling |
