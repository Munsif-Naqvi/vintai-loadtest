# Live Sessions

Lifecycle, scheduling, the 60-minute duration cap, the optional "upcoming listings" feature, and live updates through the live rooms.

## Lifecycle

```
Scheduled → Live → Ended         (manual, supplier-initiated)
Scheduled → Expired              (automatic — never started, went stale)
Live      → Expired              (automatic — hit the 60-minute cap)
```

`Ended` and `Expired` are deliberately distinct terminal states: `Ended` means the supplier chose to stop; `Expired` means the system closed it automatically (either it never started, or it ran out of time). This distinction exists specifically to give the supplier UI accurate, honest messaging about *why* a session is over, not just *that* it is.

## Two Entry Paths to "Live," Same Eligibility Gate

A supplier can either go live immediately (creating a session directly at `Live`) or start a session that was previously `Scheduled`. **Both paths require the same two checks**: the supplier must be `Verified`, and the supplier must have **at least one currently `Published` listing** — a supplier with nothing published cannot go live at all, regardless of which entry path they use.

Both paths also save the Cloudflare live input's WHEP playback URL on the session (`live_sessions.webrtc_playback_url`), in the same service-role write that records `cloudflare_stream_id`. The watch page reads it from there, so a viewer joining never calls the Cloudflare API: Cloudflare limits API calls per account, and a popular session would otherwise make one per viewer. Sessions started before the column existed have `NULL` and fall back to a Cloudflare lookup until they end.

## The 60-Minute Cap

The deadline is `started_at + 60 minutes` — **never `scheduled_start_at`**. A session scheduled 12 hours in advance that actually starts broadcasting late still gets its full, uninterrupted 60 minutes from the moment it actually starts.

Enforcement is layered, deliberately:
1. **A pg_cron sweep** (`expire_overdue_live_sessions()`, every 30 seconds) — the reliability backstop, guaranteeing the database reaches a correct state even if the supplier's browser is completely gone (crashed, closed) at the exact moment of expiry.
2. **Inline boundary checks** inside `present_listing()` and grading-job creation — reject the action outright if the session's deadline has already passed, even in the brief window before the next cron sweep catches up.
3. **A client-side countdown** on the supplier's own broadcast page — purely informational; when it reaches zero, it calls the same expiry RPC the cron job uses, so the *effect* is identical whether the supplier's own browser or the cron sweep is what actually performs the transition. Whichever caller's atomic conditional `UPDATE` actually matches the row is authoritative; the other becomes a safe no-op.

**A known, accepted limitation**: the cron sweep can only perform pure-SQL work (flipping status, closing presentations). It cannot call the Cloudflare API to actually tear down the broadcast, or tell the session's live room so already-connected viewers are updated — both require the TypeScript layer. In the normal case this doesn't matter (the supplier's own browser triggers the full cascade), but if that browser is also gone at the exact moment of expiry, already-connected viewers won't get an immediate push — they'll see the correct state on their next reload, but not instantly. This was a deliberate scope decision, not an oversight: closing this gap fully would require new infrastructure (`pg_net` or similar) that wasn't judged worth adding for this.

## "Upcoming Listings" — Presentation Schedule, Not a Purchase Queue

Before or during a session, a supplier may optionally select which of their listings they intend to present (`live_session_selected_listings`). This is:
- **Entirely optional.** A supplier who never touches it sees zero change to how presenting already works.
- **Purely informational for viewers**, not a restriction — the supplier can still present *any* eligible listing at any time, selected or not.
- **Not a reservation, queue, waitlist, or purchase-priority mechanism of any kind.** An earlier wireframe draft depicted something resembling a purchase queue; this was explicitly rejected as a product decision — VintAI's purchase model remains direct Buy Now with atomic first-payment-wins inventory claiming, with no queueing concept anywhere in the domain. Do not reintroduce queue/reservation semantics under this feature's name.
- **Automatically dropped once shown.** The design was deliberately simplified: once a selected listing has been presented at least once (even briefly), it's removed from the "upcoming" list entirely — no "already shown" tag, no way for it to reappear there even if the supplier presents it again later in the same session. The supplier can still re-present it via the separate, unrestricted ad-hoc picker; it just won't show in "Upcoming" again. The underlying selection row is not deleted when this happens — it just becomes a harmless, permanently-hidden artifact for that session.
- Kept live for already-watching viewers through the session's live room: selecting or deselecting publishes the new list, and every item switch carries it too (presenting is exactly the moment a listing could newly drop out of the list). See "Live Updates and the Viewer Count" below.

See `presentations.md` for why "a listing can be presented more than once" is what makes the simple "drop once shown" rule correct rather than misleading.

## Live Updates and the Viewer Count (live rooms, 2026-11-19)

Everything a viewer sees change during a session arrives through the session's **live room**: one Cloudflare Durable Object per session, in the `live-rooms/` Worker (see `live-rooms/README.md`). The app tells the room once when something happens; the room keeps the latest state and sends it to every viewer connected to it.

- **Events** (`features/live-sessions/realtime/live-room.ts`): an item switch, which carries the item, its public listing details and the upcoming list; upcoming-list changes; grading started and grading result; session ended. Each is published by the code that made the change, after the database write succeeds, and never fails that action if the room can't be reached.
- **The watch page** (`hooks/use-live-room.ts`) opens one WebSocket to its session's room. It gets the current state at once and the whole state again after every event, so it never calls the app or the database while watching. If the connection drops, it reconnects after a random, growing delay and catches up from its first message.
- **The viewer count** is the number of watch pages connected to the room. It rides along with every event; otherwise the room sends it at most once a minute, and only when it changed. The supplier's own workspace connects as an *observer* and is never counted. Unlike the old presence system, a viewer counts from when the page connects to the room, not from when their video starts.
- **Opening the watch page** reads the session, its current item and details, the upcoming list and the playback address from the shared cache, once per session rather than once per viewer (`getCachedWatchPageData`). Every write that changes them clears that session's entry at once (`liveSessionTag`); the room's first message then carries the live state anyway. Only a signed-in viewer's own profile is read per viewer. The cached page ignores the heartbeat time, which changes every 15 s: it never says "reconnecting" on load (the player shows its own state), and the startup window and 60-minute cap still apply. (Free-plan load test, 2026-11-20: ~6 reads per viewer queued Supabase up at about 1,300 viewers joining.)
- **Discovery cards** (home, `/live`, supplier profiles) get counts from the server in one batch request, shared through the public cache, so they can be up to a minute old. The supplier dashboard reads its own count from the Worker when it loads.
- **Grading** is relayed as published by the app, which alone holds the room's publish secret, so a supplier can't forge a result. It names its presentation, and the page shows only grading for the item currently on screen.
- **A full room** (more viewers than `MAX_VIEWERS_PER_ROOM`, 10,000 by default) refuses only the live updates, with close code 4001. That viewer still gets the video and the item the page loaded with, and can buy it; a notice says the session is very busy and offers "Show latest item" (one reload of the page's data, only when tapped). The page keeps retrying the room about once a minute and drops the notice once it's in.
- **Known limit (unchanged):** when the pg_cron sweep expires a session and the supplier's browser is gone, no app code runs, so the room is not told. Viewers see the session has ended on their next load (see "The 60-Minute Cap" above).

The old database presence (`live_session_viewers`, with a heartbeat every 10 s and a count poll every 7 s from every viewer) is retired. Its functions can no longer be called (`20261119120000_retire_viewer_presence_rpcs.sql`); the table remains only because `end_live_session()` still clears it.
