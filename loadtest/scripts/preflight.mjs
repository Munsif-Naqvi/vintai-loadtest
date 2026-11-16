// Run before every test session. Catches the setup problems that make a
// load test measure the wrong thing:
//   - the app is the dev server (npm run dev) or a different build than
//     out/actions.json came from → every server action answers 404
//   - this machine is far from the Supabase region → every query pays the
//     distance, and the results measure the internet, not the app
//   - this machine's clock is off → realtime delivery times are wrong
//
//   node loadtest/scripts/preflight.mjs
import crypto from 'node:crypto'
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
  const res = await fetch(`${env.supabaseUrl}/rest/v1/rpc/get_live_session_viewer_count`, {
    method: 'POST',
    headers: { apikey: env.anonKey, authorization: `Bearer ${env.anonKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ p_live_session_id: crypto.randomUUID() }),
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
if (timings.length) {
  const rtt = median(timings)
  if (rtt <= 60) ok(`one database call takes ${Math.round(rtt)} ms from this machine`)
  else
    bad(
      `one database call takes ${Math.round(rtt)} ms from this machine (should be under ~60 ms)`,
      'this machine is far from the Supabase region. Every page makes several calls, so pages will be slow ' +
        'because of distance alone. Run the app and the load scripts on a cloud machine in the same region as the project.'
    )
}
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
    await callAction(appUrl, '/live', 'registerLiveSessionViewer', [crypto.randomUUID()])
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

console.log(problems ? `\n${problems} problem(s) found. Fix them before running a test.\n` : '\nAll checks passed. Ready to test.\n')
process.exit(problems ? 1 : 0)
