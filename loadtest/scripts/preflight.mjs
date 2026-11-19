// Run before every test session. Catches the setup problems that make a
// load test measure the wrong thing:
//   - the app is the dev server (npm run dev) or a different build than
//     out/actions.json came from → every server action answers 404
//   - this machine is far from the Supabase region → every query pays the
//     distance, and the results measure the internet, not the app (checked
//     by TCP connect time, which is pure network distance)
//   - this machine's clock is off → realtime delivery times are wrong
//
//   node loadtest/scripts/preflight.mjs
import crypto from 'node:crypto'
import net from 'node:net'
import { loadEnv, readJson } from '../lib/env.mjs'

const env = loadEnv({ needServiceRole: false })
readJson('actions.json') // fails clearly if extract-actions was never run
const { callAction } = await import('../lib/http.mjs')

let problems = 0
const ok = (msg) => console.log(`  ✔ ${msg}`)
const bad = (msg, fix) => {
  problems++
  console.log(`  ✖ ${msg}`)
  if (fix) console.log(`      → ${fix}`)
}
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]

console.log(`\nSupabase (${env.projectRef})`)
const timings = []
let skewMs = null
for (let i = 0; i < 7; i++) {
  const t0 = performance.now()
  // A public read any signed-out visitor can make (live_sessions_select_public):
  // proves the URL and anon key, and that the schema is there.
  const res = await fetch(`${env.supabaseUrl}/rest/v1/live_sessions?select=id&limit=1`, {
    headers: { apikey: env.anonKey, authorization: `Bearer ${env.anonKey}` },
  })
  await res.text()
  const elapsed = performance.now() - t0
  if (!res.ok) {
    bad(`Supabase answered HTTP ${res.status}`, 'check the URL and anon key in loadtest/.env.loadtest, and that the migrations were pushed (step 1)')
    break
  }
  if (i > 0) timings.push(elapsed) // the first call includes connection setup
  const serverDate = Date.parse(res.headers.get('date'))
  if (serverDate) skewMs = Date.now() - elapsed / 2 - serverDate - 500 // Date header has 1 s resolution
}
// Distance: time to open a TCP connection, which is one network round trip
// and nothing else. Same region is a few ms; another continent is 100+.
const host = new URL(env.supabaseUrl).hostname
const port = Number(new URL(env.supabaseUrl).port) || (env.supabaseUrl.startsWith('https') ? 443 : 80)
const connectTimes = []
for (let i = 0; i < 5; i++) {
  connectTimes.push(
    await new Promise((resolve) => {
      const t0 = performance.now()
      const socket = net.connect(port, host, () => {
        resolve(performance.now() - t0)
        socket.destroy()
      })
      socket.on('error', () => resolve(null))
    })
  )
}
const network = median(connectTimes.filter((t) => t != null))
if (network == null) bad(`could not open a connection to ${host}`)
else if (network <= 20) ok(`network round trip to Supabase: ${network.toFixed(1)} ms (same region)`)
else
  bad(
    `network round trip to Supabase: ${Math.round(network)} ms (same region is under ~5 ms)`,
    'this machine is far from the Supabase region, so every database call pays the distance and the test ' +
      'measures the internet, not the app. Run the app and the load scripts on a machine in the same region as the project.'
  )
// Informational: a full API call includes Supabase's own processing, which
// is part of what the test measures (slower on small plans).
if (timings.length) console.log(`  · one full database API call takes ${Math.round(median(timings))} ms (includes Supabase's processing)`)
if (skewMs != null) {
  if (Math.abs(skewMs) <= 1500) ok('this machine\'s clock agrees with Supabase\'s')
  else bad(`this machine's clock is ~${(skewMs / 1000).toFixed(1)} s off`, 'turn on automatic time sync, or the realtime delivery times will be wrong')
}

for (const appUrl of env.appUrls) {
  console.log(`\nApp at ${appUrl}`)
  let html = ''
  const pageTimes = []
  try {
    for (let i = 0; i < 4; i++) {
      const t0 = performance.now()
      const res = await fetch(`${appUrl}/`, { signal: AbortSignal.timeout(60_000) })
      html = await res.text()
      if (i > 0) pageTimes.push(performance.now() - t0)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    }
  } catch (error) {
    bad(`homepage failed: ${error.message}`, 'is the app running at this address? (step 2)')
    continue
  }

  if (html.includes('next-devtools')) {
    bad('this is the development server (npm run dev)', 'stop it and run "npm run build", then "npm run start" (add "-- -p 4000" for port 4000). Dev mode is many times slower and rejects the test\'s server actions.')
  } else {
    ok('production build (npm run start)')
  }

  const page = median(pageTimes)
  if (page <= 1500) ok(`homepage renders in ${Math.round(page)} ms with no load`)
  else bad(`homepage takes ${(page / 1000).toFixed(1)} s with no load at all`, 'fix this before load testing: see the database-distance and dev-mode checks above')

  try {
    // Signed out, this refuses at once ("must be signed in"): proves the
    // action id matches this build, with no side effects.
    await callAction(appUrl, '/listings', 'initiatePurchase', [crypto.randomUUID(), 1, {}])
    ok('server actions match loadtest/out/actions.json')
  } catch (error) {
    if (error.status === 404) {
      bad(
        'the app does not recognise the server-action ids in loadtest/out/actions.json',
        'run the app from the same build: "npm run build", then "node loadtest/scripts/extract-actions.mjs", then "npm run start". ' +
          'Every app server must run that same build.'
      )
    } else {
      bad(`server action call failed: ${error.message}`)
    }
  }
}

console.log(`\nLive rooms${env.roomsUrl ? ` at ${env.roomsUrl}` : ''}`)
if (!env.roomsUrl) {
  bad('LOADTEST_ROOMS_URL is not set', "set it to the app's LIVE_ROOMS_URL (the live-rooms Worker); viewers connect there")
} else {
  try {
    const health = await fetch(`${env.roomsUrl}/`, { signal: AbortSignal.timeout(10_000) })
    if (!(await health.text()).includes('ok')) throw new Error(`HTTP ${health.status}`)
    // A viewer connection, as the watch page opens it, to a room no one uses.
    const t0 = performance.now()
    const first = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${env.roomsUrl.replace(/^http/, 'ws')}/rooms/${crypto.randomUUID()}`)
      const timer = setTimeout(() => reject(new Error('no message within 10 s')), 10_000)
      ws.addEventListener('message', (event) => {
        clearTimeout(timer)
        ws.close()
        resolve(JSON.parse(event.data))
      })
      ws.addEventListener('error', () => reject(new Error('connection failed')))
    })
    if (first.type !== 'snapshot') throw new Error(`unexpected first message ${first.type}`)
    ok(`a viewer connection gets its first message in ${Math.round(performance.now() - t0)} ms`)
  } catch (error) {
    bad(`live rooms not reachable: ${error.message}`, 'check LOADTEST_ROOMS_URL, and that the Worker is deployed (live-rooms/README.md)')
  }
}

console.log(problems ? `\n${problems} problem(s) found. Fix them before running a test.\n` : '\nAll checks passed. Ready to test.\n')
process.exit(problems ? 1 : 0)
