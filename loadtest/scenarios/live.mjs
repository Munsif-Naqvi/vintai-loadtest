// Live-session load test: suppliers broadcasting and viewers watching.
// No video is sent or played: video goes from Cloudflare to the browser
// and never touches our servers. Everything else a live session does to
// the app and Supabase is reproduced as the real code does it today:
//
//   supplier  heartbeat to /api/live-sessions/:id/broadcast-heartbeat every 15s,
//             switches the presented item every --present-every seconds
//   viewer    loads the watch page, joins the same 3 realtime channels the
//             page joins, registers + heartbeats every 10s, polls the viewer
//             count every 7s, and on every item switch fetches the listing
//             and the upcoming list (what the page does)
//
// Run the two roles in separate processes (and viewers across several
// processes or machines once you go past ~2,000 viewers per process):
//
//   node loadtest/scenarios/live.mjs --role suppliers --suppliers 100 --duration 1800
//   node loadtest/scenarios/live.mjs --role viewers --viewers 2000 --ramp 600 --duration 1800
import { RealtimeClient } from '@supabase/realtime-js'
import crypto from 'node:crypto'
import { loadEnv, parseArgs, readJson, fail, sleep, jitter, pick, pickAppUrl } from '../lib/env.mjs'
import { Metrics } from '../lib/stats.mjs'
import { getPage, callAction } from '../lib/http.mjs'
import { serviceClient, selectAll, chunk, rpcAsUser } from '../lib/supabase.mjs'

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
const VIEWER_HEARTBEAT_MS = 10_000 // VIEWER_HEARTBEAT_INTERVAL_MS
const VIEWER_COUNT_POLL_MS = 7_000 // VIEWER_COUNT_POLL_INTERVAL_MS

const metrics = new Metrics(`live-${args.role}`, {
  thresholds: {
    default: { p95: 1000, errorPct: 1 },
    'realtime: presentation delivery': { p95: 2000 },
    'realtime: join channel': { p95: 5000, errorPct: 1 },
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
            .time('supplier: present listing (rpc)', () =>
              rpcAsUser(auth.accessToken, 'present_listing', { p_live_session_id: session.id, p_listing_id: listing.id })
            )
            .catch(() => {})
          nextPresentAt = Date.now() + jitter(args.presentEvery * 1000, 0.3)
        }
        await sleep(jitter(SUPPLIER_HEARTBEAT_MS, 0.05))
        if (running() && active) await heartbeat()
      }

      if (active) {
        await rpcAsUser(auth.accessToken, 'end_live_session', { p_live_session_id: session.id }).catch(() => {})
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
  const sessionIds = await findLiveSessions()
  const choose = weightedPicker(sessionIds)
  const buyerSessions = users.buyers.map((b) => sessions[b.id]).filter(Boolean)
  if (args.loggedInViewers > 0 && !buyerSessions.length) fail('No buyer sessions saved. Run scripts/login.mjs --buyers 200.')

  console.log(`Ramping ${args.viewers} viewers over ${args.ramp}s across ${sessionIds.length} live sessions (${args.distribution})`)

  const viewers = []
  let started = 0
  let connected = 0
  let disconnected = 0
  metrics.gauge('viewers', () => started)
  metrics.gauge('realtime_connected', () => connected)
  metrics.gauge('realtime_dropped', () => disconnected)

  const testStartedAt = new Date().toISOString()

  const runOne = async (index) => {
    await sleep((args.ramp * 1000 * index) / args.viewers)
    if (!running()) return
    started++
    const sessionId = choose()
    const auth = Math.random() < args.loggedInViewers ? pick(buyerSessions) : null
    const cookie = auth?.cookie
    const watchPath = `/live/${sessionId}/watch`
    const appUrl = pickAppUrl()
    const viewer = { sessionId, subscribedAt: null, received: new Set(), timers: [], client: null }
    viewers.push(viewer)

    await metrics.time('viewer: watch page load', () => getPage(appUrl + watchPath, { cookie, failIfContains: WATCH_PAGE_FAILURES })).catch(() => {})
    if (!running()) return

    // Same three channels the watch page joins (live-viewer-experience.tsx,
    // live-grading-result-viewer.tsx), on one socket as in the browser.
    const token = auth?.accessToken || env.anonKey
    const client = new RealtimeClient(`${env.supabaseUrl}/realtime/v1`, {
      params: { apikey: env.anonKey },
      accessToken: async () => token,
    })
    viewer.client = client
    const onPresentation = (payload) => {
      const row = payload.new || {}
      if (!row.id || viewer.received.has(row.id)) return
      viewer.received.add(row.id)
      if (row.created_at) metrics.sample('realtime: presentation delivery', Date.now() - Date.parse(row.created_at))
      // What the page does on every switch: both fire at once, from every viewer.
      metrics.time('viewer: fetch presented listing', () => callAction(appUrl, watchPath, 'getPresentedListingDetails', [row.listing_id], { cookie })).catch(() => {})
      metrics.time('viewer: fetch upcoming listings', () => callAction(appUrl, watchPath, 'getUpcomingListingsForLiveSessionAction', [sessionId], { cookie })).catch(() => {})
    }

    const channels = [
      client.channel(`presentations-for-session:${sessionId}`).on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'presentations', filter: `live_session_id=eq.${sessionId}` },
        onPresentation
      ),
      client
        .channel(`selected-listings-for-session:${sessionId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_session_selected_listings', filter: `live_session_id=eq.${sessionId}` }, () => {})
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'live_session_selected_listings', filter: `live_session_id=eq.${sessionId}` }, () => {}),
      client.channel(`live-session:${sessionId}`, { config: { private: true } }).on('broadcast', { event: 'session_ended' }, () => {}),
    ]

    let joined = 0
    let wasConnected = false
    await Promise.all(
      channels.map(
        (channel) =>
          new Promise((resolve) => {
            const t0 = performance.now()
            let settled = false
            channel.subscribe((status, err) => {
              if (status === 'SUBSCRIBED') {
                if (!settled) {
                  settled = true
                  metrics.record('realtime: join channel', performance.now() - t0, true)
                  resolve()
                }
                if (++joined === channels.length && !wasConnected) {
                  wasConnected = true
                  connected++
                  viewer.subscribedAt = Date.now()
                }
              } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                if (!settled) {
                  settled = true
                  metrics.record('realtime: join channel', performance.now() - t0, false, err?.message || status)
                  resolve()
                } else if (wasConnected && running()) {
                  wasConnected = false
                  connected--
                  disconnected++
                  metrics.count(`realtime: dropped after join (${status})`)
                }
              }
            })
          })
      )
    )

    // Presence: registered once the player is "connected" (webrtc-player.tsx).
    const viewerToken = await metrics
      .time('viewer: register', async () => {
        const t = await callAction(appUrl, watchPath, 'registerLiveSessionViewer', [sessionId], { cookie })
        if (!t) throw new Error('register returned null')
        return t
      })
      .catch(() => null)

    if (viewerToken) {
      viewer.timers.push(
        setInterval(() => {
          metrics
            .time('viewer: heartbeat', async () => {
              const ok = await callAction(appUrl, watchPath, 'heartbeatLiveSessionViewer', [viewerToken, sessionId], { cookie })
              if (ok !== true) throw new Error('heartbeat rejected (viewer expired)')
            })
            .catch(() => {})
        }, VIEWER_HEARTBEAT_MS)
      )
    }
    const poll = () =>
      metrics
        .time('viewer: poll viewer count', async () => {
          const n = await callAction(appUrl, watchPath, 'getLiveSessionViewerCount', [sessionId], { cookie })
          if (typeof n !== 'number') throw new Error('count returned null')
        })
        .catch(() => {})
    poll()
    viewer.timers.push(setInterval(poll, VIEWER_COUNT_POLL_MS))
  }

  await Promise.all(Array.from({ length: args.viewers }, (_, i) => runOne(i)))
  while (running()) await sleep(1000)

  for (const v of viewers) {
    v.timers.forEach(clearInterval)
    v.client?.disconnect()
  }

  // Did every viewer get every item switch that happened while it was watching?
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
      if (p.at > v.subscribedAt + 2000 && p.at < endedAt - 5000) {
        expected++
        if (v.received.has(p.id)) delivered++
      }
    }
  }
  const deliveryPct = expected ? +((delivered / expected) * 100).toFixed(2) : null
  const neverConnected = viewers.filter((v) => !v.subscribedAt).length
  console.log(`\nItem-switch updates delivered: ${delivered}/${expected} (${deliveryPct ?? '-'}%)`)
  console.log(`Viewers that never got a working realtime connection: ${neverConnected}/${viewers.length}`)

  return metrics.finish({
    options: args,
    label: args.label,
    details: { sessions: sessionIds.length, expectedUpdates: expected, deliveredUpdates: delivered, neverConnected },
    checks: [
      {
        op: 'realtime: item switches delivered ≥ 99%',
        pass: deliveryPct == null || deliveryPct >= 99,
        problems: deliveryPct != null && deliveryPct < 99 ? [`${deliveryPct}% delivered`] : [],
      },
      {
        op: 'realtime: viewers connected ≥ 99%',
        pass: neverConnected <= viewers.length * 0.01,
        problems: neverConnected > viewers.length * 0.01 ? [`${neverConnected} of ${viewers.length} never connected`] : [],
      },
    ],
  })
}

const passed = args.role === 'suppliers' ? await runSuppliers() : await runViewers()
process.exit(passed ? 0 : 1)
