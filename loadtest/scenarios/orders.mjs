// Orders load test: buyers placing orders at a steady rate, through the real
// purchase action and the real Stripe webhook route (Stripe itself is the
// local mock). Afterwards it checks every order ended in the right state.
//
//   node loadtest/scenarios/orders.mjs --orders-per-minute 120 --duration 600
//
// --hot-listings 3 --hot-stock 10 makes every buyer fight over the same 3
// listings with 10 bales each, to prove stock is never oversold.
import crypto from 'node:crypto'
import { loadEnv, parseArgs, readJson, fail, sleep, pick, pickAppUrl } from '../lib/env.mjs'
import { Metrics } from '../lib/stats.mjs'
import { getPage, callAction } from '../lib/http.mjs'
import { serviceClient, selectAll, chunk } from '../lib/supabase.mjs'

const args = parseArgs({ ordersPerMinute: 60, duration: 600, hotListings: 0, hotStock: 10, label: '' })
const env = loadEnv()
if (!env.stripeWebhookSecret) fail('Set LOADTEST_STRIPE_WEBHOOK_SECRET to the same whsec_ value as the app build (README step 2).')
const db = serviceClient()
const users = readJson('users.json')
const sessions = readJson('sessions.json')
const buyers = users.buyers.map((b) => sessions[b.id]).filter(Boolean)
if (!buyers.length) fail('No buyer sessions saved. Run scripts/login.mjs --buyers 200.')

let listingIds = Object.values(readJson('listings.json')).flat().map((l) => l.id)
let hotStart = null
if (args.hotListings > 0) {
  listingIds = listingIds.slice(0, args.hotListings)
  const { error } = await db.from('listings').update({ available_quantity: args.hotStock, status: 'Published' }).in('id', listingIds)
  if (error) fail(`could not reset hot listings: ${error.message}`)
  hotStart = Object.fromEntries(listingIds.map((id) => [id, args.hotStock]))
  console.log(`Hot mode: all buyers target ${listingIds.length} listings with ${args.hotStock} bales each`)
}

const SHIPPING = {
  recipientName: 'Load Test Buyer',
  phone: '020 7946 0958',
  addressLine1: '1 Test Street',
  addressLine2: null,
  city: 'London',
  state: null,
  postalCode: 'SW1A 1AA',
  country: 'GB',
}

function signedWebhook(paymentIntentId) {
  const payload = JSON.stringify({
    id: `evt_mock_${crypto.randomBytes(8).toString('hex')}`,
    object: 'event',
    api_version: '2024-06-20',
    created: Math.floor(Date.now() / 1000),
    type: 'payment_intent.amount_capturable_updated',
    data: { object: { id: paymentIntentId, object: 'payment_intent', status: 'requires_capture' } },
  })
  const t = Math.floor(Date.now() / 1000)
  const v1 = crypto.createHmac('sha256', env.stripeWebhookSecret).update(`${t}.${payload}`).digest('hex')
  return { payload, signature: `t=${t},v1=${v1}` }
}

const metrics = new Metrics('orders', { thresholds: { default: { p95: 1500, errorPct: 1 } } })
const placed = []
let inFlight = 0
metrics.gauge('orders_in_flight', () => inFlight)

async function placeOrder() {
  inFlight++
  const buyer = pick(buyers)
  const listingId = pick(listingIds)
  const appUrl = pickAppUrl()
  try {
    await metrics.time('page: listing detail', () => getPage(`${appUrl}/listings/${listingId}`, { cookie: buyer.cookie }))
    const result = await metrics.time('order: start purchase (action)', () =>
      callAction(appUrl, `/checkout/listing/${listingId}`, 'initiatePurchase', [listingId, 1, SHIPPING], { cookie: buyer.cookie })
    )
    if (!result?.success) {
      metrics.count(`purchase refused: ${result?.error || 'unknown'}`)
      return
    }
    const paymentIntentId = result.clientSecret.split('_secret_')[0]
    placed.push({ orderId: result.orderId, paymentIntentId, listingId })
    await sleep(1000 + Math.random() * 3000) // buyer types card details
    const { payload, signature } = signedWebhook(paymentIntentId)
    await metrics.time('order: stripe webhook (capture)', async () => {
      const res = await fetch(`${appUrl}/api/stripe/webhook`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'stripe-signature': signature },
        body: payload,
        signal: AbortSignal.timeout(30_000),
      })
      await res.text()
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    })
  } catch {
    // recorded by metrics
  } finally {
    inFlight--
  }
}

console.log(`Placing ~${args.ordersPerMinute} orders/minute for ${args.duration}s`)
const endsAt = Date.now() + args.duration * 1000
const gapMs = 60_000 / args.ordersPerMinute
const pending = []
while (Date.now() < endsAt) {
  pending.push(placeOrder())
  await sleep(-Math.log(1 - Math.random()) * gapMs) // random arrivals, averaging the target rate
}
await Promise.all(pending)
await sleep(3000)

// Every order should be Paid, except (in hot mode) the ones that lost the race.
const statuses = {}
const rows = []
for (const ids of chunk(placed.map((p) => p.orderId), 200)) {
  rows.push(...(await selectAll(() => db.from('orders').select('id, status, listing_id, quantity').in('id', ids))))
}
for (const r of rows) statuses[r.status] = (statuses[r.status] || 0) + 1
console.log('\nOrder states after the run:', statuses)

const checks = []
if (!placed.length) {
  checks.push({ op: 'orders were placed', pass: false, problems: ['no purchase succeeded, so nothing was tested'] })
} else if (hotStart) {
  const after = await selectAll(() => db.from('listings').select('id, available_quantity').in('id', listingIds))
  let consistent = true
  for (const l of after) {
    const paid = rows.filter((r) => r.listing_id === l.id && r.status === 'Paid').reduce((a, r) => a + r.quantity, 0)
    const ok = paid <= hotStart[l.id] && l.available_quantity === hotStart[l.id] - paid
    if (!ok) consistent = false
    console.log(`  listing ${l.id}: started ${hotStart[l.id]}, paid ${paid}, left ${l.available_quantity}${ok ? '' : '  ✖ MISMATCH'}`)
  }
  checks.push({ op: 'stock never oversold', pass: consistent, problems: consistent ? [] : ['paid orders and remaining stock do not add up'] })
} else {
  const notPaid = rows.length - (statuses.Paid || 0)
  checks.push({ op: 'every order ended Paid', pass: notPaid === 0, problems: notPaid ? [`${notPaid} orders not Paid`] : [] })
}

process.exit(metrics.finish({ options: args, label: args.label, details: { orderStatuses: statuses }, checks }) ? 0 : 1)
