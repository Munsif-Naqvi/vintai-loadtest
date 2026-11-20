# Mobile Testing Strategy

How mobile work is verified, layer by layer, and the acceptance criteria agreed for each milestone. Nothing here is implemented yet [P]. Where a threshold has not been agreed, it is marked **TBD (M2)**: it is to be set from real-device measurements, not invented.

Tags: **[V]** verified against the repository · **[P]** approved plan · **[A]** assumption still to validate.

## 1. Backend Unit/Integration Tests and Web Regression (M1)

[V] The web project uses Vitest (`vitest.config.ts`), and CI (`.github/workflows/ci.yml`) runs `tsc --noEmit`, lint with `--max-warnings=0`, `npm test` and `next build`. Server Action tests mock `@/lib/supabase/server`; 33 test files do so.

[V] Met in M1 (verified in M1.12): the full suite passes, including the original tests unchanged; tests below are implemented except where marked. M1 requires:
- **All existing tests pass unchanged.** The Server Action wrappers keep calling `createClient()`, so the existing mocks still apply.
- **Unit tests for each new core function**, mirroring the existing per-action tests: success, each error message, and that role, verification and ownership checks run inside the core.
- **Grading concurrency and idempotency tests** (mock Supabase, like `src/features/grading-jobs/validation/capture-grading-job-media*.test.ts`):
  1. Two concurrent `processGradingJob` calls on one Pending job call OpenAI once.
  2. Cancelled while OpenAI runs: the Completed write matches nothing; the result is `Cancelled`; never Completed or Failed.
  3. Cancelled, then OpenAI throws: `markFailed('Processing')` is a no-op.
  4. Pending job with three images: processing runs; nothing is uploaded.
  5. Job already Processing or finished when a resume arrives: no processing; the current result is returned.
  6. `expectedImageNumber` already recorded: `alreadyRecorded`, no upload.
  7. `expectedImageNumber` out of sequence: 409 with the current count.
  8. The storage path matches `${jobId}/${n}-<uuid>.<ext>`.
  9. A duplicate image-number violation deletes only that attempt's own file.
  10. Calls without `expectedImageNumber` (web) behave exactly as today.
- **Manual web regression** on staging, after M1: sign in, go live, broadcast, present, grade, end, buy (including the webhook), ship, complete. Plus the checkout page's new owner-only behaviour.
- **Manual concurrency check** of cancel vs completion against a staging database (a script under `supabase/verification/`, not a migration) [P, M3].

## 2. Mobile API Tests (M1)

For every `/api/mobile/*` route (`api-contract.md`). [V] Implemented in `src/features/*/validation/mobile-*-routes.test.ts`, except the items marked [A] below, which need a live Supabase project (staging) and can't be checked with mocks:

- **Authentication:** missing, malformed, expired and signed-out tokens return 401. [A] The anon key and the service-role key used as Bearer tokens also return 401. Playback (#9) and viewer counts (#17) work without a token.
- **Authorization:**
  - wrong role → 403;
  - unverified supplier → 403;
  - another user's session, job or order → **404**, not 403.
  - User IDs in the body are ignored.
- **State:** each 409 path (not `Live`, not `Scheduled`, outside the 12 h window, grading already in progress, job not Pending, order not Pending).
- **Responses:**
  - responses match the allowlisted shape;
  - no `rtmp*` fields anywhere;
  - `whipUrl` only for the verified owner of a `Live` session;
  - `Cache-Control: no-store` on every response;
  - JSON error format and status codes per `api-contract.md`.
- **Live-room routes (#15–#17)** [V]: the switch and upcoming changes go through the shared cores, which tell the room after the database write and never fail the action if the room is unreachable (`present-listing-room.test.ts`, `select-listing-for-live-session.test.ts`, `mobile-live-room-routes.test.ts`); playback returns the room address but never the publish secret.
- **Live room on device** [P]: the watch screen joins from the first message; reconnects after airplane mode and after the app returns from the background; stops on close 4000; shows a message on 4001; the supplier's observer connection isn't counted.
- **Checkout resume (#14):**
  - non-owner, supplier of the listing, and missing order all → 404;
  - non-Pending order → no secret;
  - PaymentIntent metadata, amount, currency or capture-method mismatch → 404;
  - `requires_capture` / `processing` / `succeeded` / `canceled` → `resumable: false` with no secret;
  - only `requires_payment_method` / `requires_confirmation` / `requires_action` return a secret.
- **No secret values in logs:** a test or review step confirms routes don't log bodies, WHIP URLs or client secrets.

## 3. Native Integration Tests on Real Devices (M0, M2, M3, M5, M6)

Run on at least one physical iPhone and one mid-range physical Android device, using EAS development builds. Simulators can't validate camera, WebRTC, audio routing or thermals.

- **M0:** the dependency gate in `native-integrations.md` § E.
- **M2:** livestream proof of concept (§ 5 criteria).
- **M3:** grading proof of concept (§ 5 criteria).
- **M5/M6:** full journeys on release-like builds.

## 4. Cross-Client Tests

| Publisher → viewer | Purpose |
|---|---|
| Mobile supplier → web reseller | Mobile WHIP output plays in browsers; switches, upcoming changes, grading and end made through routes #7, #10, #12, #15 and #16 reach the web watch page through the live room |
| Web supplier → mobile reseller | Existing web output plays in the mobile WHEP player; the mobile watch screen receives every change from the live room |
| Mobile supplier → mobile reseller | End to end on native |
| Web supplier → web reseller | Control: confirms the web is unchanged after M1 |

In each pairing, check that presenting, switching, grading results and session end appear correctly on the viewer, and that a purchase made during the live session completes.

## 5. Acceptance Criteria

**Livestream (M2 go/no-go):**

| Criterion | Pass if |
|---|---|
| Audio and video, all four pairings | 10/10 attempts each |
| Latency (on-screen clock) | Median < 3 s, p90 < 4 s |
| Publish connect time | p90 < 5 s on Wi-Fi |
| Codec | Negotiated codec and encoder recorded via `getStats`. H.264 with an Android hardware encoder, or VP8 plays on every viewer type |
| Camera switch while live | No reconnect; viewers see the new camera within 2 s; 10/10 |
| iOS viewer audio | Plays through the loudspeaker |
| Wi-Fi ↔ mobile data | Back to broadcasting within the recovery window, session not expired; 5/5 |
| Background / foreground, lock screen, phone call | The correct recovery case runs (`native-integrations.md` § B); no heartbeat is sent while the conditions fail; 5/5 each |
| App killed, relaunched within the window | Explicit Resume restores the broadcast; 3/3 |
| 60-minute run | The server ends it at the cap; no crash; battery and thermal results recorded against **TBD (M2)** thresholds |
| Concurrency | 10 mixed web/mobile viewers all play; publisher unaffected |

**AI grading (M3 go/no-go):**
- Three frames captured from the live track on iOS and Android, with **no viewer-visible interruption** (no freeze over 200 ms in the viewer's frame stats).
- All three upload; existing grading runs; the result shows for the right presentation on web and mobile viewers.
- Cancellation works while Pending and while Processing.
- Injected faults leave no duplicate media or corrupted job state: a lost response on shots 1, 2 and 3; a killed process between upload and recording; a timeout during processing.
- Grading quality on the same garments is no worse than web capture (rate of `assessable` results).
- Normal processing time is measured to set the "offer Cancel" threshold, and compared with the Netlify function limit.

**Checkout and orders (M6):**
- PaymentSheet success → order `Paid`.
- 3DS challenge completes.
- A dismissed sheet leaves the order `Pending`, and it is resumable via #14.
- Two buyers race for the last unit: the loser ends `Payment Failed` and is never charged [V webhook behaviour].
- **Decline, then a retry in the same sheet:** the retry is refused, the order ends `Payment Failed`, and the buyer is never charged. A new checkout then succeeds (new order, new PaymentIntent).
- Supplier marks `Shipped` → reseller sees it → reseller marks `Completed`. Out-of-order transitions do nothing (atomic conditional RPCs [V]).

**Release (M7/M8):** every criterion above re-passes on release builds, and the web regression suite and manual checklist pass.
