# VintAI live rooms

A Cloudflare Worker with one **Durable Object "live room" per live session**. The app tells a room once when something happens on stream; the room keeps the latest state and sends it to every viewer connected to it.

This replaces, for viewers, Supabase Realtime (one message per viewer per change, capped at 10,000 connections and 2,500 messages a second) and the per-viewer presence writes to the database. The decision and its reasons are in the design proposal: one room per session, rooms wake only on events, the viewer count rides along with events, and nothing a viewer receives makes it call back.

## How it works

| Route | Who | What |
|---|---|---|
| `GET /` | anyone | Health check |
| `GET /rooms/:sessionId` (WebSocket) | viewers | Get a `snapshot` (current state + viewer count) at once, then an `update` after every event, and a `count` at most once a minute when it changed. Add `?observer=1` for the supplier's own screen (not counted) |
| `POST /rooms/:sessionId/events` | the app only (`Authorization: Bearer <ROOM_PUBLISH_SECRET>`) | Publish one event: `presentation` (new item, optionally with the upcoming list), `upcoming`, `grading`, `session_ended` |
| `GET /rooms/:sessionId/count` | the app only (same secret) | Current viewer count |

Message shapes and validation are in [`src/protocol.ts`](src/protocol.ts), which the Next.js app imports too, so both sides share one contract. The room relays item, upcoming and grading contents as JSON without interpreting them.

**Room rules:**
- **Order:** every event carries `at`, when the change happened in the database. An older event arriving late is ignored, so the screen never goes backwards. A new item clears the previous item's grading.
- **Sleeping:** the room uses the WebSocket Hibernation API, so open connections cost nothing while it sleeps. Viewers' keep-alive `ping` is answered `pong` by the runtime without waking it.
- **The count:** it rides along with each event. Otherwise one alarm sends it at most once a minute, only when it changed.
- **Session end:** viewers get the final state and are disconnected (close code 4000). Later viewers are told "ended". The room's storage is deleted an hour later.
- **Capacity:** past `MAX_VIEWERS_PER_ROOM` (10,000), extra viewers are turned away with close code 4001. Their video still plays from Cloudflare Stream; only the live overlay is missing.
- **Security:**
  - Viewers only listen: anything other than `ping` closes their connection (4002).
  - Only the app can publish, with the shared secret, which is compared in constant time.
  - Session ids must be UUIDs.
  - Viewer connections can be limited to your site's origins with `ALLOWED_ORIGINS`. A request with no Origin header (the mobile app) is allowed.

## Developing

```bash
cd live-rooms
```

```bash
npm ci
```

```bash
npm run typecheck
```

`npm test` runs the tests inside workerd (the Workers runtime): the real Durable Object, WebSockets, storage and alarms.

```bash
npm test
```

To run it locally on port 8787, first put `ROOM_PUBLISH_SECRET=<anything>` in `live-rooms/.dev.vars`. That file is git-ignored. Then:

```bash
npm run dev
```

## Deploying

Two environments in `wrangler.jsonc`: `test` (Worker `vintai-live-rooms-test`, used with the test Supabase project and preview deployments) and `production` (Worker `vintai-live-rooms`). It needs the Workers Paid plan (Durable Objects). The step-by-step setup comes with stage 1 of the build; secrets are set with `wrangler secret put`, never written in this repo.
