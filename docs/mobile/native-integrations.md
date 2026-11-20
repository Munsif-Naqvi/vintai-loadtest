# Mobile Native Integrations

The native technology the mobile app depends on: pinned versions, livestreaming over the existing Cloudflare WHIP/WHEP setup, AI-grading frame capture, Stripe PaymentSheet, and the M0 validation gate that must pass before any native code is written.

Tags: **[V]** verified against the repository or pinned package source · **[P]** approved plan · **[A]** assumption still to validate.

## A. Stack and Pinned Versions

[P] React Native on **Expo development builds** (not Expo Go), Expo Router, `@supabase/supabase-js`, `react-native-webrtc`, the Stripe React Native SDK, a local native **frame-capture** module, Zod and the platform-independent shared modules (`architecture.md` § C).

These are **proposed pins, not proof of a working build**. They were checked against npm metadata and package contents, and the combination is only proven once M0 (§ E) passes.

| Package | Version | Basis |
|---|---|---|
| `expo` | **56.0.24** | `sdk-56` dist-tag. `@config-plugins/react-native-webrtc@15.0.2` is built against SDK 56 tooling (`expo-module-scripts ^56`, peer `expo >=56`) [V]. SDKs 57/58 exist but are untested with the plugin [A] |
| `react-native` | **0.85.3** | SDK 56 `bundledNativeModules.json` [V]. New Architecture only |
| `react` | **19.2.3** | SDK 56 [V] (the web uses `^19.2.8` separately) |
| `@config-plugins/react-native-webrtc` | **15.0.2** | Latest [V] |
| `react-native-webrtc` | **124.0.8** (primary); **155.0.1** (approved fallback) | 124.0.8 (Jul 2026) shipped alongside plugin 15.x. Both expose `RTCRtpTransceiver.setCodecPreferences`, iOS `WebRTCModule.localTracks` and Android `WebRTCModule.getTrack(-1, id)` [V]. Neither has New Architecture codegen specs, so they run through the interop layer [V]; whether that works is [A] |
| `@stripe/stripe-react-native` | **0.64.0** | SDK 56 bundled version [V]. Do **not** use the latest (0.84.x) |
| `react-native-webview` | **13.16.1** | SDK 56 [V]; Stripe peer dependency [V] |
| `@react-native-async-storage/async-storage` | **2.2.0** | SDK 56 [V] |
| `@supabase/supabase-js` | **2.112.2** | Matches the root lockfile [V] |
| `zod` | **4.6.6** | Matches the root lockfile [V] |
| `libphonenumber-js` | **1.13.11** | Matches the root lockfile [V] |
| `expo-dev-client` | ~56.0.28 | SDK 56 [V] |
| `expo-router` | ~56.2.22 | SDK 56 [V] |
| `expo-keep-awake` | ~56.0.3 | SDK 56 [V] |
| `expo-linking` | ~56.0.19 | SDK 56 [V] |
| `expo-build-properties` | ~56.0.27 | SDK 56 [V]; only if WebRTC needs deployment-target or minSdk overrides [A] |
| `react-native-url-polyfill` | 4.0.0 | Latest [V]; whether supabase-js still needs it on RN 0.85 is [A] |

[P] Install with `npx expo install` and commit the lockfile. Keep `zod`, `libphonenumber-js` and `@supabase/supabase-js` equal to the root versions, enforced by a CI check.

## B. Livestreaming (WHIP/WHEP)

**The architecture is fixed:** Cloudflare Stream with WHIP publish and WHEP playback, exactly as on the web. There is **no RTMP, HLS or alternate streaming path**, not even as a fallback.
- [V] HLS returns 204 for WHIP-ingested inputs on this account, and LL-HLS negotiation fails (`src/lib/cloudflare/stream.ts`).

**What the web does today [V]** (`src/features/live-sessions/components/browser-broadcaster.tsx`, `webrtc-player.tsx`):
- **Camera and microphone:** `getUserMedia({ video: { facingMode: 'environment' }, audio: true })`. Switching cameras uses `RTCRtpSender.replaceTrack` with the new device's track, without reconnecting. Mute toggles `audioTrack.enabled`.
- **Codec:** prefers H.264 via `setCodecPreferences`. The repo records no reason for this; `createLiveInput` sets only `recording`.
- **Connection setup:** waits up to 2 s for ICE gathering before sending the offer; POSTs the offer to the WHIP URL; keeps `Location` for `DELETE` on stop. STUN only (Cloudflare and Google).
- **Heartbeat:** every 15 s while the connection is `connected` (5 s until 2026-11-18). Reconnecting means a new connection and a new WHIP POST.
- **Playback:** recvonly WHEP with retries at 2, 3, 5, 5, 8, 8 and 10 s (about 41 s in total), then a manual Reconnect.
- **Live updates and the viewer count:** one WebSocket to the session's live room, opened when the watch page loads (`use-live-room.ts`). The viewer counts from that moment, not from when the video starts. Viewer presence (a heartbeat every 10 s) was retired on 2026-11-19.

**Mobile plan [P]:**
- Port the same WHIP/WHEP logic to `react-native-webrtc`: `RTCView` for preview and playback, a front/back toggle by `facingMode` with `replaceTrack`, and mute via `track.enabled`.
- **Prefer H.264**, for parity with the web publisher whose output web viewers already play. [A] Cloudflare forwards the publisher's codec. M2 records the negotiated codec and encoder via `getStats` and also tests VP8 playback on every viewer type.
- Keep the screen awake while broadcasting (`expo-keep-awake`).

**Session timing (server-authoritative) [V]:**
- 3-minute startup window after activation, plus a one-time 2-minute extension.
- 60-minute cap from `broadcast_started_at`.
- `record_broadcast_heartbeat` accepts heartbeats only while the last one was under 105 s ago (`20261118120000_supplier_heartbeat_15s.sql`).
- The recovery deadline is last heartbeat + 15 s + 90 s (`getBroadcastDeadlines`).
- pg_cron expires overdue sessions every 30 s.
- Viewers see `reconnecting` once heartbeats are 25 s stale (`BROADCAST_STALE_AFTER_MS`, `deriveBuyerAvailability`).
- Mobile uses `serverNow` from #4/#5/#6 (`api-contract.md`) to correct for device clock skew, as the web does.

**Heartbeat rule [P].** Every 15 s, the app sends a heartbeat **only if all of these hold**:

1. The app is foregrounded (`AppState === 'active'`). Leaving `active` pauses heartbeats immediately.
2. The WebRTC connection is `connected`.
3. The local video track is `live` and enabled.
4. `framesSent` (outbound video stats) **increased since the last check**. This is what proves video is actually leaving the device, not just that JavaScript is running.
5. The server has not reported the session ended (a 409 from #4, or the supplier's own observer connection to the live room closing with 4000).

If any condition fails, heartbeats stop and the server's recovery window runs. Recovery never calls "end session".

**Recovery cases [P]:**

1. **Existing connection survives a return to the foreground.**
   - If the OS stopped or muted the camera track, re-acquire the camera and `replaceTrack` (no new WHIP request).
   - Heartbeats resume once `framesSent` rises.
2. **New WHIP connection within the recovery window.**
   - Close the old connection; get a fresh URL from #3; create a new connection; send a new WHIP POST; best-effort `DELETE` of the old resource.
   - Heartbeats resume per the rule above. A 409 means the session is over: stop and show the reason (`deriveExpiryReason`).
3. **App killed and relaunched.**
   - Find the supplier's own `Live` session (`getMyLiveSessions`) and its timing (#6).
   - If still eligible, the supplier **explicitly taps Resume**: camera permission, then case 2.
   - If not, call #8 and show the expiry reason.
   - If broadcasting never started, the startup deadline applies instead of the recovery window.

**No background broadcasting.** It is out of scope for V1.
- [A] iOS stops camera capture and pauses JavaScript in the background.
- [A] Android closes the camera for background apps but may keep JavaScript running, which is why rule 4 exists.
- [A] The lock screen and phone calls behave like backgrounding.
- **Exactly how long case 1 holds on each platform must be measured in M2, not assumed.**

**Viewer side.**
- [V] The web player stops retrying after about 41 s; this is an accepted existing limitation.
- [P] The mobile player keeps retrying while the session is still within its recovery window.
- [P] The watch screen holds one live-room WebSocket for everything else (the item, upcoming list, grading, count, end) and follows `api-contract.md` § Live Room: the `ping` keep-alive, reconnect with jittered backoff, and catch up from the first message. Reconnect it on returning to the foreground and on network changes. It never polls.

## C. AI Grading Frame Capture

**What the web does today [V]** (`src/features/live-sessions/components/live-grading-panel.tsx`, `src/features/grading-jobs/actions/capture-grading-job-media.ts`, `src/features/grading-jobs/ai/process-grading-job.ts`):
1. `startLiveGradingJob` requires an active presentation and creates the job (`create_grading_job`; at most one active job per presentation). It then tells the session's live room that grading started.
2. Three shots (Full Front, Close-up, Full Back) are taken by **drawing the live preview `<video>` into a Canvas and encoding a JPEG**. The broadcast keeps running.
3. Each shot is uploaded through `captureGradingJobMedia`: Zod (JPEG/PNG/WebP, ≤ 5 MB), service-role Storage upload to `grading-job-media`, then the `create_grading_job_media` RPC. The image number is computed server-side.
4. The third upload runs `processGradingJob` **synchronously**:
   - signed URLs, then gpt-4o, then Zod validation;
   - the Match / Mismatch / Uncertain decision is made in application code; the model never sees the declared grade;
   - the result is sent to the session's live room, which keeps it, so a viewer who joins later still sees it.
5. Results belong to the **presentation**, not the listing (`docs/grading.md`).

**Why mobile needs a native module.**
- React Native has no Canvas or `HTMLVideoElement`.
- [V] `react-native-webrtc` (124.0.8 and 155.0.1) has **no frame-capture API**.
- [A] Screenshotting an `RTCView` is expected to return black frames, because video renders on a GPU surface.

**Plan [P].** A local Expo module (`mobile/modules/frame-capture/`) exposing `captureFrame(trackId)`:
1. Look up the local video track: iOS `WebRTCModule.localTracks[trackId]`, Android `WebRTCModule.getTrack(-1, trackId)` [V: both public].
2. Attach a one-shot `RTCVideoRenderer` (iOS) or `VideoSink` (Android) and take one frame.
3. Apply the frame's rotation, encode a JPEG (~0.85 quality), write it to a temp file, and detach.

- **[A]** Sinks and renderers only observe raw frames before encoding, so the outgoing track is not replaced, stopped or interrupted.
- **[A]** Reaching the `WebRTCModule` instance from an Expo module under bridgeless New Architecture is the main risk. The approved fallback is a `patch-package` patch adding the same method inside `react-native-webrtc`.
- **The module must never open a separate camera session or interrupt the broadcast.** If non-disruptive capture can't be achieved, **mobile grading is deferred** (suppliers grade from the web workspace).

**Upload and server side [P].** Frames go to `POST /api/mobile/grading-jobs/:id/media` (`api-contract.md` #11). Analysis and the grade decision stay server-side and unchanged.

**Retry and idempotency.**

[V] What's already safe:
- Pending → Processing is a single conditional update (`.eq('status','Pending')` with a row check), so only one processing run reaches OpenAI.
- Writing the result (Completed) and every "mark Failed" after processing starts only apply while the job is still Processing, so a late model response can't overwrite a cancelled job.
- `cancel_grading_job` only affects jobs that are Pending or Processing.

[V] Current gaps:
- With a fixed path `${jobId}/${n}.${ext}` and "next number = count + 1", a **lost response** makes a blind retry save the same frame as the next shot.
- A **process killed between upload and recording** leaves a file that blocks every retry ("already exists"), so the job is stuck until cancelled.
- A job that is Pending with three images can't restart processing.
- A job stuck in Processing (e.g. a function timeout) has no sweeper and blocks re-grading of that presentation until it is cancelled.

[P] Smallest fixes (M1, inside `capture-media-core.ts`; no migration):
1. A unique path per attempt, `${jobId}/${n}-${uuid}.${ext}`. The bucket policy only checks that the first folder is the job id [V]. A failed attempt deletes only its own file.
2. Mobile always sends `expectedImageNumber`:
   - already recorded: return `alreadyRecorded` without uploading;
   - out of sequence: 409 with the current count.
   The web omits it, so the web is unchanged.
3. If the job is Pending with three images, run `processGradingJob` (resume).

[P] App rules:
- Upload one shot at a time.
- If the third upload's response is lost or times out, poll `getGradingJobResult`. It returns `Pending` / `Processing` / `Completed` / `Failed` / `Cancelled`.
- After a job has been in `Processing` past a threshold set from M3 measurements, offer Cancel.

## D. Payments (Stripe PaymentSheet)

**Existing flow, unchanged [V]** (`docs/payments.md`):
- `initiatePurchase` creates a **manual-capture** PaymentIntent in GBP, with no Stripe customer and no `payment_method_types`, plus a `Pending` order with an immutable snapshot.
- The webhook (`src/app/api/stripe/webhook/route.ts`) then:
  1. receives `amount_capturable_updated`;
  2. claims inventory atomically (`claim_inventory_for_payment_intent`);
  3. captures and runs `confirm_order_paid`, or cancels when stock has run out;
  4. maps `payment_intent.payment_failed` / `canceled` to `mark_order_payment_failed`.
- Payment creation, authorization handling, inventory claiming, capture, cancellation and every order transition **stay server-side**.

**Mobile plan [P]:**
1. `POST /api/mobile/orders` (#13).
2. `initPaymentSheet({ paymentIntentClientSecret, merchantDisplayName, returnURL })`, with `returnURL` a deep link on the app's scheme via `expo-linking`.
3. `presentPaymentSheet()`.
4. Poll the order status until `Paid` or `Payment Failed`, as `checkout-form.tsx` does every 2 s [V].
5. Resume a `Pending` order via #14.

**To verify in test mode [A]:**
- PaymentSheet confirms manual-capture PaymentIntents without a customer or ephemeral key.
- 3DS completes inside the sheet.
- Which automatic payment methods appear. Restrict them in the Stripe Dashboard to ones that support manual capture.
- Physical goods are exempt from app-store in-app purchase rules; confirm at submission.

**After a decline [V server; P app].** A decline ends the checkout: the server fails the order and cancels the PaymentIntent, so a retry inside the sheet is refused by Stripe. When `presentPaymentSheet()` reports a decline, the app should poll until `Payment Failed`, then offer a new checkout (new order, new PaymentIntent). It should never re-present the sheet for the same order (`docs/payments.md`).

## E. Native Validation Gate (M0)

No native implementation starts until M0 passes [P]. M0 is a throwaway EAS **development build** with exactly the pinned versions in § A, run on **one physical iPhone and one physical Android device**. It must:

1. Show a camera preview through `react-native-webrtc` `getUserMedia`.
2. Create a WebRTC connection and apply the H.264 codec preference.
3. Initialise Stripe PaymentSheet with a test PaymentIntent.
4. Run a stub local Expo module that finds a local WebRTC video track by id.

**If `react-native-webrtc@124.0.8` fails**, repeat with the approved fallback `155.0.1`. **If both fail**, stop and report the failing step, device, OS and logs. Do not switch the streaming architecture or downgrade Expo without a new decision.
