# Mobile V1 Scope

What the first mobile release covers, what it deliberately leaves out, and which existing limitations it accepts. V1 aims for **operational completeness of the essential journeys**:

- a supplier can run a complete live sale from a phone;
- a reseller can discover, watch, buy and manage orders from a phone, without needing the website.

It does **not** aim to reproduce the whole web app; everything outside V1 stays available on the web.

Everything here is approved scope [P]; none of it is implemented yet. Business rules come from the existing domain docs (`docs/supplier.md`, `docs/reseller.md`, `docs/live-sessions.md`, `docs/presentations.md`, `docs/grading.md`, `docs/orders.md`, `docs/payments.md`) and do not change for mobile.

## Supplier

- **Sign-in and verification states**, mirroring `getPostAuthRoute` [V]: `Verified`, `Pending` and `Rejected` screens. Only `Verified` suppliers can go live; this is enforced server-side.
- **View existing listings** and their status and availability, read-only.
- **View orders** and order details.
- **Mark orders as shipped** (`ship_order`, `Paid` → `Shipped`).
- **Sessions:**
  - view scheduled sessions;
  - create a scheduled session;
  - **go live now**;
  - **start a scheduled session**.
  - Going live requires at least one `Published` listing [V].
- **The complete live workspace**, matching `src/features/live-sessions/components/supplier-live-workspace.tsx` [V]:
  - **Camera and broadcast:** preview, front/back switch, microphone mute, start/stop broadcasting.
  - **Status:** broadcast status, the startup countdown with the one-time extension, the 60-minute and recovery countdowns, and the viewer count.
  - **Presenting:** present a listing and switch between listings (`present_listing`); see the active presentation.
  - **Upcoming listings:** add and remove *existing* listings for the session while it is `Scheduled` or `Live`. This manages the association only; it never edits the listing.
  - **AI grading** of the presented garment from the live video track, with results tied to the correct presentation. Subject to the M3 proof of concept; deferred if non-disruptive capture fails.
  - **Ending:** end the session through the server, keeping the existing lifecycle (`Ended` vs `Expired`, expiry reasons).

## Reseller

- **Sign-in.**
- **Browse and search** published listings (`search_listings`).
- **Listing details** and available quantity.
- **Discover sessions:** scheduled and live sessions.
- **Watch live sessions:**
  - see the currently presented listing and its grading result;
  - see upcoming listings;
  - open the presented listing.
- **Buy Now and checkout:** the existing shipping form (country, then phone, then address) and payment through Stripe PaymentSheet over the existing manual-capture flow, including resuming a `Pending` order.
- **Orders:** order history, details and status.
- **Mark received:** mark orders received/completed (`complete_order`, `Shipped` → `Completed`).

## Explicit Exclusions (V1)

All remain available on the web where they exist today.

- Creating marketplace listings, and editing listing fields (price, quantity, description, images).
- Reviews.
- Sign-up and password reset (stay on the web; not in the agreed V1 list).
- Background broadcasting.
- Separate-camera grading. Grading is deferred instead if non-disruptive capture fails.
- Stripe Connect onboarding and supplier payouts [V: not implemented anywhere].
- Automated carrier tracking [V: `ship_order` takes only the order id].
- Push notifications. Status changes appear on refresh.
- Analytics.
- Admin functionality.
- The RTMP/OBS "broadcast details" panel (`ViewBroadcastDetailsButton`): the phone is the camera.

## Accepted Existing Limitations

V1 keeps parity with these web limitations:

- **Scheduled sessions can't be edited or cancelled** [V]. Clients have no update or delete privilege on `live_sessions`. Unstarted sessions expire through the pg_cron sweep 12 hours after their scheduled time.
- ~~Viewers who join late don't receive earlier grading results.~~ Resolved by the live rooms (2026-11-19) [V]: the room keeps the latest grading for the item on screen and sends it in its first message.
- **Web viewers stop auto-retrying playback after about 41 s** [V] (`webrtc-player.tsx`). If a supplier's recovery takes longer, web viewers tap Reconnect.
- **Abandoned `Pending` orders are never cleaned up** [V]. This is unchanged.

## External Dependencies (not mobile tasks)

Owned separately, and not implemented, modified or estimated by the mobile project:

1. **Listings privilege fix.** Resolved: `20261108130000_listings_column_privileges.sql` replaced the table-wide `insert, update` grant with column-level grants (`docs/authorization.md`). The mobile project does not change its grants, policies or migrations.
2. **Payment Failed retry fix.** Resolved. A decline is terminal for its checkout: the webhook fails the order and cancels the PaymentIntent, so a retry inside PaymentSheet is refused by Stripe. If a retry authorizes before the decline is processed, the webhook finds the earlier failed attempt before claiming stock, fails the order and releases the hold (`docs/payments.md`, "Decline Then Retry"). After a decline the buyer starts a new checkout (new order, new PaymentIntent).

Other release prerequisites (configuration, not code):
- Stripe Dashboard payment methods compatible with manual capture.
- The Netlify function time limit confirmed against the synchronous third grading upload (measured in M3).
- Apple Developer, Google Play and EAS accounts.

## Open Questions

- Should sign-up or password reset ever move to mobile? Not in V1; would need a separate decision.
- Should the approved mobile technical assessment and roadmap be committed under `docs/mobile/`? It currently lives outside the repository. These docs summarise only what implementation needs.
