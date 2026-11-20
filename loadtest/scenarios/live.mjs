// Live-session load test: suppliers broadcasting and viewers watching.
// No video is sent or played: video goes from Cloudflare to the browser
// and never touches our servers. Everything else a live session does to
// the app, Supabase and the live rooms is reproduced as the real code does:
//
//   supplier  heartbeat to /api/live-sessions/:id/broadcast-heartbeat every 15s;
//             switches the presented item every --present-every seconds
//             through the real presentListing action, which saves it and
//             publishes it to the session's live room; ends the session
//             through the real end route (which tells the room)
//   viewer    loads the watch page once, then holds one WebSocket to the
//             session's live room (LOADTEST_ROOMS_URL), with the page's
//             keep-alive ping and reconnect behaviour. Like the real page,
//             it calls nothing else while watching.
//
// Run the two roles in separate processes (and viewers across several
// processes or machines once you go past ~2,000 viewers per process):
//
//   node loadtest/scenarios/live.mjs --role suppliers --suppliers 100 --duration 1800
//   node loadtest/scenarios/live.mjs --role viewers --viewers 2000 --ramp 600 --duration 1800
import crypto from 'node:crypto'
import { loadEnv, parseArgs, readJson, fail, sleep, jitter, pick, pickAppUrl } from '../lib/env.mjs'
import { Metrics } from '../lib/stats.mjs'
import { getPage, callFormAction } from '../lib/http.mjs'
import { serviceClient, selectAll, chunk } from '../lib/supabase.mjs'

const args = parseArgs({
  role: '',
  suppliers: 100,
  supplierOffset: 0,
  viewers: 500,
  ramp: 300,
  duration: 1800,
  presentEvery: 120,
  loggedInViewers: 0.3,
  distribution: 'popular',
  sessionsWait: 600,
  label: '',
})

if (!['suppliers', 'viewers'].includes(args.role)) fail('Pass --role suppliers or --role viewers')
if (args.duration > 3300) fail('--duration must stay under 55 minutes: the app ends a live session 60 minutes after it starts.')

const env = loadEnv()
const db = serviceClient()
const users = readJson('users.json')
const sessions = readJson('sessions.json')

// The watch page's error/unavailable screens (HTML-escaped as served).
const WATCH_PAGE_FAILURES = [
  'Couldn&#x27;t load this live session',
  'This live session isn&#x27;t available',
  'This session hasn&#x27;t gone live yet',
]

const SUPPLIER_HEARTBEAT_MS = 15_000 // BROADCAST_HEARTBEAT_INTERVAL_MS
// The watch page's live-room client (hooks/use-live-room.ts).
const KEEPALIVE_MS = 30_000
const CLOSE_SESSION_ENDED = 4000
const CLOSE_ROOM_FULL = 4001
// Same reconnect rules as the watch page (hooks/use-live-room.ts,
// reconnectDelay): the first retry spread over a window that grows with the
// room's size (~500 reconnects/s per room, 1–30 s), later ones doubling
// from 2 s to 30 s ±50%, and the backoff reset only after a connection has
// stayed up for a minute.
const STABLE_CONNECTION_MS = 60_000
const reconnectDelay = (attempt, roomSize = 0) => {
  const spread = Math.min(30_000, Math.max(1_000, (roomSize / 500) * 1000))
  if (attempt === 0) return Math.round(Math.random() * spread)
  return Math.round(Math.min(30_000, Math.max(spread, 1_000 * 2 ** attempt)) * (0.5 + Math.random()))
}

const metrics = new Metrics(`live-${args.role}`, {
  thresholds: {
    default: { p95: 1000, errorPct: 1 },
    // Supplier's switch saved → app publishes → room → every viewer.
    'room: item switch delivery': { p95: 2000 },
    'room: join (first message)': { p95: 5000, errorPct: 1 },
  },
})

const testEndsAt = Date.now() + args.duration * 1000
let stopping = false
process.on('SIGINT', () => {
  console.log('\nStopping early (Ctrl+C)…')
  stopping = true
})
const running = () => !stopping && Date.now() < testEndsAt

// ---------------------------------------------------------------- suppliers

async function runSuppliers() {
  const listings = readJson('listings.json')
  const chosen = users.suppliers.slice(args.supplierOffset, args.supplierOffset + args.suppliers)
  const missing = chosen.filter((s) => !sessions[s.id])
  if (missing.length) fail(`${missing.length} suppliers have no saved session. Run scripts/login.mjs --suppliers ${args.supplierOffset + args.suppliers}.`)
  if (chosen.length < args.suppliers) fail(`Only ${chosen.length} seeded suppliers available. Run scripts/seed.mjs with more --suppliers.`)

  // End anything left over from an earlier run for these suppliers.
  for (const ids of chunk(chosen.map((s) => s.id), 200)) {
    await db.from('live_sessions').update({ status: 'Ended', ended_at: new Date().toISOString() }).in('supplier_id', ids).in('status', ['Scheduled', 'Live'])
  }

  let live = 0
  let lost = 0
  metrics.gauge('suppliers_live', () => live)
  metrics.gauge('sessions_lost', () => lost)

  const startSpread = Math.min(args.ramp, 120) * 1000 // keep inside the 180s broadcast-startup window
  console.log(`Starting ${chosen.length} suppliers over ${startSpread / 1000}s…`)

  await Promise.all(
    chosen.map(async (supplier, i) => {
      await sleep((startSpread * i) / chosen.length)
      if (!running()) return
      const auth = sessions[supplier.id]
      const appUrl = pickAppUrl()
      const own = listings[supplier.id] || []
      if (!own.length) fail(`Supplier ${supplier.email} has no listings. Re-run seed.mjs.`)

      // Go live. Done with the service role so no Cloudflare live input is
      // created. Like the app's go-live, it saves the playback URL with the
      // session, so watch pages don't call Cloudflare (the mock counts any
      // that still do).
      const now = new Date().toISOString()
      const streamId = crypto.randomBytes(16).toString('hex')
      const { data: session, error } = await metrics.time('supplier: go live (db insert)', async () => {
        const result = await db
          .from('live_sessions')
          .insert({
            supplier_id: supplier.id,
            title: `Load test live ${i + 1}`,
            status: 'Live',
            scheduled_start_at: now,
            started_at: now,
            cloudflare_stream_id: streamId,
            webrtc_playback_url: `https://mock.invalid/${streamId}/webRTC/play`,
          })
          .select('id')
          .single()
        if (result.error) throw new Error(result.error.message)
        return result
      }).catch((e) => ({ error: e }))
      if (error) return

      await db.from('live_session_selected_listings').insert(own.map((l) => ({ live_session_id: session.id, listing_id: l.id })))
      live++

      let active = true
      const heartbeat = async () => {
        try {
          const res = await metrics.time('supplier: broadcast heartbeat', async () => {
            const r = await fetch(`${appUrl}/api/live-sessions/${session.id}/broadcast-heartbeat`, {
              method: 'POST',
              headers: { cookie: auth.cookie },
              signal: AbortSignal.timeout(30_000),
            })
            await r.text()
            if (r.status !== 200 && r.status !== 409) throw new Error(`HTTP ${r.status}`)
            return r
          })
          if (res.status === 409) {
            active = false
            lost++
            live--
          }
        } catch {
          // recorded by metrics; the real broadcaster keeps trying too
        }
      }

      await heartbeat()
      let nextPresentAt = Date.now()
      let itemIndex = 0
      while (running() && active) {
        if (Date.now() >= nextPresentAt) {
          const listing = own[itemIndex++ % own.length]
          await metrics
            .time('supplier: present listing (action)', async () => {
              const result = await callFormAction(
                appUrl,
                `/supplier/live-sessions/${session.id}/present`,
                'presentListing',
                [session.id, listing.id, null, new FormData()],
                { cookie: auth.cookie }
              )
              if (!result?.success) throw new Error(result?.error || 'present refused')
            })
            .catch(() => {})
          nextPresentAt = Date.now() + jitter(args.presentEvery * 1000, 0.3)
        }
        await sleep(jitter(SUPPLIER_HEARTBEAT_MS, 0.05))
        if (running() && active) await heartbeat()
      }

      if (active) {
        // The real end path (shared with the web action): ends it in the
        // database and tells the room, which disconnects its viewers.
        await metrics
          .time('supplier: end session', async () => {
            const r = await fetch(`${appUrl}/api/mobile/live-sessions/${session.id}/end`, {
              method: 'POST',
              headers: { authorization: `Bearer ${auth.accessToken}` },
              signal: AbortSignal.timeout(30_000),
            })
            await r.text()
            if (!r.ok) throw new Error(`HTTP ${r.status}`)
          })
          .catch(() => {})
        live--
      }
    })
  )

  return metrics.finish({ options: args, label: args.label })
}

// ------------------------------------------------------------------ viewers

async function findLiveSessions() {
  const supplierIds = users.suppliers.map((s) => s.id)
  const deadline = Date.now() + args.sessionsWait * 1000
  let lastCount = -1
  while (true) {
    const rows = []
    for (const ids of chunk(supplierIds, 200)) {
      rows.push(...(await selectAll(() => db.from('live_sessions').select('id, started_at').in('supplier_id', ids).eq('status', 'Live'))))
    }
    if (rows.length && rows.length === lastCount) return rows.map((r) => r.id)
    lastCount = rows.length
    if (Date.now() > deadline) {
      if (rows.length) return rows.map((r) => r.id)
      fail('No live load-test sessions found. Start the suppliers process first.')
    }
    console.log(rows.length ? `Found ${rows.length} live sessions, waiting for more to start…` : 'Waiting for the suppliers process to start sessions…')
    await sleep(rows.length ? 15_000 : 5_000)
  }
}

function weightedPicker(ids) {
  if (args.distribution === 'even') return () => pick(ids)
  // "popular": a few sessions get most viewers, like a real marketplace.
  const weights = ids.map((_, i) => 1 / Math.pow(i + 1, 0.8))
  const total = weights.reduce((a, b) => a + b, 0)
  return () => {
    let r = Math.random() * total
    for (let i = 0; i < ids.length; i++) if ((r -= weights[i]) <= 0) return ids[i]
    return ids[ids.length - 1]
  }
}

async function runViewers() {
  if (!env.roomsUrl) fail('Set LOADTEST_ROOMS_URL to the live-rooms Worker the app publishes to (README step 3).')
  const sessionIds = await findLiveSessions()
  const choose = weightedPicker(sessionIds)
  const buyerSessions = users.buyers.map((b) => sessions[b.id]).filter(Boolean)
  if (args.loggedInViewers > 0 && !buyerSessions.length) fail('No buyer sessions saved. Run scripts/login.mjs --buyers 200.')

  console.log(`Ramping ${args.viewers} viewers over ${args.ramp}s across ${sessionIds.length} live sessions (${args.distribution})`)

  const viewers = []
  let started = 0
  let connected = 0
  let reconnects = 0
  let messages = 0
  metrics.gauge('viewers', () => started)
  metrics.gauge('room_connected', () => connected)
  metrics.gauge('reconnects', () => reconnects)
  metrics.gauge('messages_in', () => messages)

  const testStartedAt = new Date().toISOString()
  const testStartedMs = Date.now()
  const drops = []

  const runOne = async (index) => {
    await sleep((args.ramp * 1000 * index) / args.viewers)
    if (!running()) return
    started++
    const sessionId = choose()
    const auth = Math.random() < args.loggedInViewers ? pick(buyerSessions) : null
    const appUrl = pickAppUrl()
    // presentation id -> when this viewer first saw it
    const viewer = { sessionId, subscribedAt: null, received: new Map(), ended: false, socket: null, keepAlive: null, retry: null }
    viewers.push(viewer)

    await metrics
      .time('viewer: watch page load', () =>
        getPage(`${appUrl}/live/${sessionId}/watch`, { cookie: auth?.cookie, failIfContains: WATCH_PAGE_FAILURES })
      )
      .catch(() => {})
    if (!running()) return

    // Same connection the watch page holds (hooks/use-live-room.ts).
    const url = `${env.roomsUrl.replace(/^http/, 'ws')}/rooms/${sessionId}`
    let attempt = 0
    let roomSize = 0
    let stableTimer = null
    let isConnected = false
    const open = () => {
      if (!running() || viewer.ended) return
      const t0 = performance.now()
      let first = true
      const ws = new WebSocket(url)
      viewer.socket = ws
      ws.addEventListener('open', () => {
        stableTimer = setTimeout(() => (attempt = 0), STABLE_CONNECTION_MS)
        viewer.keepAlive = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('ping'), KEEPALIVE_MS)
      })
      ws.addEventListener('message', (event) => {
        if (typeof event.data !== 'string' || !event.data.startsWith('{')) return
        messages++
        const message = JSON.parse(event.data)
        if (typeof message.viewerCount === 'number') roomSize = message.viewerCount
        if (first) {
          first = false
          metrics.record('room: join (first message)', performance.now() - t0, true)
          if (!isConnected) {
            isConnected = true
            connected++
          }
          viewer.subscribedAt ??= Date.now()
        }
        const id = message.state?.presentation?.presentationId
        if (id && !viewer.received.has(id)) viewer.received.set(id, Date.now())
      })
      ws.addEventListener('close', (event) => {
        clearInterval(viewer.keepAlive)
        clearTimeout(stableTimer)
        if (first) metrics.record('room: join (first message)', performance.now() - t0, false, `closed ${event.code}`)
        if (isConnected) {
          isConnected = false
          connected--
        }
        if (!running()) return
        if (event.code === CLOSE_SESSION_ENDED) {
          viewer.ended = true
          return
        }
        reconnects++
        metrics.count(`room: disconnected (${event.code})`)
        // Which room, and how big it was: tells a room restart (all of one
        // session's viewers at once) from a network blip (spread across
        // sessions).
        drops.push({ t: Math.round((Date.now() - testStartedMs) / 1000), sessionId, code: event.code, roomSize, wasConnected: !first })
        viewer.retry = setTimeout(open, event.code === CLOSE_ROOM_FULL ? 60_000 + reconnectDelay(0, roomSize) : reconnectDelay(attempt++, roomSize))
      })
    }
    open()
  }

  await Promise.all(Array.from({ length: args.viewers }, (_, i) => runOne(i)))
  while (running()) await sleep(1000)

  for (const v of viewers) {
    clearInterval(v.keepAlive)
    clearTimeout(v.retry)
    v.socket?.close(1000, 'test over')
  }

  // Did every viewer get every item switch made while it was watching, and
  // how long after the switch was saved? (presentations.created_at is when
  // the supplier's switch reached the database.)
  const endedAt = Date.now()
  const presentations = []
  for (const ids of chunk(sessionIds, 100)) {
    presentations.push(
      ...(await selectAll(() => db.from('presentations').select('id, live_session_id, created_at').in('live_session_id', ids).gte('created_at', testStartedAt)))
    )
  }
  const bySession = new Map()
  for (const p of presentations) {
    const list = bySession.get(p.live_session_id) || []
    list.push({ id: p.id, at: Date.parse(p.created_at) })
    bySession.set(p.live_session_id, list)
  }
  let expected = 0
  let delivered = 0
  for (const v of viewers) {
    if (!v.subscribedAt) continue
    for (const p of bySession.get(v.sessionId) || []) {
      const seenAt = v.received.get(p.id)
      // Only switches made while this viewer was already watching: one made
      // before it joined arrives in its first message, and the gap would
      // measure when the viewer joined, not how fast the room delivered.
      if (seenAt && p.at > v.subscribedAt) metrics.sample('room: item switch delivery', Math.max(0, seenAt - p.at))
      if (p.at > v.subscribedAt + 2000 && p.at < endedAt - 5000) {
        expected++
        if (seenAt) delivered++
      }
    }
  }
  const deliveryPct = expected ? +((delivered / expected) * 100).toFixed(2) : null
  const neverConnected = viewers.filter((v) => !v.subscribedAt).length
  console.log(`\nItem switches delivered: ${delivered}/${expected} (${deliveryPct ?? '-'}%)`)
  console.log(`Viewers that never connected to their room: ${neverConnected}/${viewers.length}; reconnects: ${reconnects}`)
  const dropBursts = summarizeDrops(drops)

  return metrics.finish({
    options: args,
    label: args.label,
    details: { sessions: sessionIds.length, expectedUpdates: expected, deliveredUpdates: delivered, neverConnected, reconnects, dropBursts },
    files: { 'drops.csv': ['t_seconds,session_id,close_code,room_size,was_connected', ...drops.map((d) => [d.t, d.sessionId, d.code, d.roomSize, d.wasConnected].join(','))].join('\n') },
    checks: [
      {
        op: 'room: item switches delivered ≥ 99%',
        pass: deliveryPct == null || deliveryPct >= 99,
        problems: deliveryPct != null && deliveryPct < 99 ? [`${deliveryPct}% delivered`] : [],
      },
      {
        op: 'room: viewers connected ≥ 99%',
        pass: neverConnected <= viewers.length * 0.01,
        problems: neverConnected > viewers.length * 0.01 ? [`${neverConnected} of ${viewers.length} never connected`] : [],
      },
    ],
  })
}

// Groups drops into 10-second windows: how many, from how many sessions,
// and the biggest share from one session. "One session, most of its
// viewers" = that room restarted; "many sessions" = something between this
// machine and Cloudflare.
function summarizeDrops(drops) {
  const windows = new Map()
  for (const d of drops) {
    const w = Math.floor(d.t / 10) * 10
    if (!windows.has(w)) windows.set(w, [])
    windows.get(w).push(d)
  }
  const bursts = [...windows.entries()]
    .sort(([a], [b]) => a - b)
    .map(([t, list]) => {
      const bySession = new Map()
      for (const d of list) bySession.set(d.sessionId, (bySession.get(d.sessionId) || 0) + 1)
      const [topSession, topCount] = [...bySession.entries()].sort((a, b) => b[1] - a[1])[0]
      const roomSize = Math.max(...list.filter((d) => d.sessionId === topSession).map((d) => d.roomSize))
      return { t, drops: list.length, sessions: bySession.size, topSession, topCount, topRoomSize: roomSize, codes: [...new Set(list.map((d) => d.code))] }
    })
  if (bursts.length) {
    console.log('\nDisconnects by 10 s window (see drops.csv):')
    for (const b of bursts) {
      console.log(
        `  t=${String(b.t).padStart(4)}s  ${String(b.drops).padStart(5)} drops from ${b.sessions} session(s); most from ${b.topSession.slice(0, 8)}: ${b.topCount} (room had ${b.topRoomSize})  codes ${b.codes.join('/')}`
      )
    }
  }
  return bursts
}

const passed = args.role === 'suppliers' ? await runSuppliers() : await runViewers()
process.exit(passed ? 0 : 1)
