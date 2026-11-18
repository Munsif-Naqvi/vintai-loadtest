# Live Sessions

Lifecycle, scheduling, the 60-minute duration cap, the optional "upcoming listings" feature, and viewer presence.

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

**A known, accepted limitation**: the cron sweep can only perform pure-SQL work (flipping status, closing presentations). It cannot call the Cloudflare API to actually tear down the broadcast, or push a Realtime Broadcast event to already-connected viewers — both require the TypeScript layer. In the normal case this doesn't matter (the supplier's own browser triggers the full cascade), but if that browser is also gone at the exact moment of expiry, already-connected viewers won't get an immediate push — they'll see the correct state on their next reload, but not instantly. This was a deliberate scope decision, not an oversight: closing this gap fully would require new infrastructure (`pg_net` or similar) that wasn't judged worth adding for this.

## "Upcoming Listings" — Presentation Schedule, Not a Purchase Queue

Before or during a session, a supplier may optionally select which of their listings they intend to present (`live_session_selected_listings`). This is:
- **Entirely optional.** A supplier who never touches it sees zero change to how presenting already works.
- **Purely informational for viewers**, not a restriction — the supplier can still present *any* eligible listing at any time, selected or not.
- **Not a reservation, queue, waitlist, or purchase-priority mechanism of any kind.** An earlier wireframe draft depicted something resembling a purchase queue; this was explicitly rejected as a product decision — VintAI's purchase model remains direct Buy Now with atomic first-payment-wins inventory claiming, with no queueing concept anywhere in the domain. Do not reintroduce queue/reservation semantics under this feature's name.
- **Automatically dropped once shown.** The design was deliberately simplified: once a selected listing has been presented at least once (even briefly), it's removed from the "upcoming" list entirely — no "already shown" tag, no way for it to reappear there even if the supplier presents it again later in the same session. The supplier can still re-present it via the separate, unrestricted ad-hoc picker; it just won't show in "Upcoming" again. The underlying selection row is not deleted when this happens — it just becomes a harmless, permanently-hidden artifact for that session.
- Kept live for already-watching viewers via Realtime (`postgres_changes` on the selection table, plus a refresh whenever a new presentation starts — since presenting is exactly the moment a listing could newly drop out of the list).

See `presentations.md` for why "a listing can be presented more than once" is what makes the simple "drop once shown" rule correct rather than misleading.

## Viewer Presence / Live Viewer Count

Deliberately ephemeral, not an analytics feature: `live_session_viewers` holds no `user_id`, no watch-duration, no history — a row represents one currently-active anonymous viewing session, identified by an opaque token, refreshed by a heartbeat (~every 10s) and expiring automatically (~30s of no heartbeat) if not refreshed. Cleanup is piggybacked onto normal register/heartbeat/count operations rather than a separate scheduled job, plus an explicit cleanup when a session ends. The displayed count is always derived by counting current, non-expired rows — never a separate incrementing counter that could drift from reality. A viewer only counts once genuinely connected via the real WHEP playback (not merely on page load), and a supplier's own preview of their own broadcast is explicitly excluded from the count.