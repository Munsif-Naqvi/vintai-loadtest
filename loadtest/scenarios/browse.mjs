// Browsing load test: shoppers moving around the marketplace pages
// (homepage, listings, search, listing detail, live discovery, suppliers),
// with a pause between pages like a real person.
//
//   node loadtest/scenarios/browse.mjs --users 500 --ramp 300 --duration 900
import { parseArgs, readJson, sleep, pick, pickAppUrl } from '../lib/env.mjs'
import { Metrics } from '../lib/stats.mjs'
import { getPage } from '../lib/http.mjs'

const args = parseArgs({ users: 200, ramp: 120, duration: 600, thinkMin: 2, thinkMax: 6, loggedIn: 0.3, label: '' })
const listingIds = Object.values(readJson('listings.json')).flat().map((l) => l.id)
const sessions = readJson('sessions.json')
const users = readJson('users.json')
const buyerSessions = users.buyers.map((b) => sessions[b.id]).filter(Boolean)
const QUERIES = ['nike', 'adidas', 'levis', 'carhartt', 'jackets', 'hoodies', 'north face', 'ralph', 'tommy', 'vintage']

// [weight, metric name, path]
const PAGES = [
  [25, 'page: home', () => '/'],
  [20, 'page: listings', () => '/listings'],
  // /search only redirects to /listings?q=…, so search on /listings itself.
  [20, 'page: search', () => `/listings?q=${encodeURIComponent(pick(QUERIES))}`],
  [25, 'page: listing detail', () => `/listings/${pick(listingIds)}`],
  [5, 'page: live discovery', () => '/live'],
  [5, 'page: suppliers', () => '/suppliers'],
]
const totalWeight = PAGES.reduce((a, p) => a + p[0], 0)
function nextPage() {
  let r = Math.random() * totalWeight
  for (const p of PAGES) if ((r -= p[0]) <= 0) return p
  return PAGES[0]
}

const metrics = new Metrics('browse', { thresholds: { default: { p95: 1000, errorPct: 1 } } })
const endsAt = Date.now() + args.duration * 1000
let active = 0
metrics.gauge('users', () => active)

await Promise.all(
  Array.from({ length: args.users }, async (_, i) => {
    await sleep((args.ramp * 1000 * i) / args.users)
    const cookie = buyerSessions.length && Math.random() < args.loggedIn ? pick(buyerSessions).cookie : undefined
    const appUrl = pickAppUrl()
    active++
    while (Date.now() < endsAt) {
      const [, name, path] = nextPage()
      await metrics.time(name, () => getPage(appUrl + path(), { cookie })).catch(() => {})
      await sleep((args.thinkMin + Math.random() * (args.thinkMax - args.thinkMin)) * 1000)
    }
    active--
  })
)

process.exit(metrics.finish({ options: args, label: args.label }) ? 0 : 1)
