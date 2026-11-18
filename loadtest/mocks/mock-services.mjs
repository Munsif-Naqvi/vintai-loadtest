// Fake Stripe + Cloudflare Stream APIs for load tests, so a test run costs
// nothing and never touches real accounts. Run it on the same machine as
// each Next.js server, and point the test build at it (README step 2).
//
// It also counts calls per minute. The Cloudflare count matters on its own:
// every watch-page load calls Cloudflare's API, and Cloudflare limits API
// calls per account, so this number tells you how close a real run would
// get to that limit.
//
//   node loadtest/mocks/mock-services.mjs --port 12111
import http from 'node:http'
import crypto from 'node:crypto'
import { parseArgs } from '../lib/env.mjs'

const args = parseArgs({ port: 12111, stripeLatencyMs: 250, cloudflareLatencyMs: 120 })

const paymentIntents = new Map()
const counts = new Map()
const perMinute = new Map()
const startedAt = Date.now()

function count(name) {
  counts.set(name, (counts.get(name) || 0) + 1)
  perMinute.set(name, (perMinute.get(name) || 0) + 1)
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms * (0.7 + Math.random() * 0.6)))
const hex = (n) => crypto.randomBytes(n).toString('hex')

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

function liveInput(uid) {
  return {
    uid,
    rtmps: { url: 'rtmps://mock.invalid/live/', streamKey: hex(16) },
    rtmp: { url: 'rtmp://mock.invalid/live/', streamKey: hex(16) },
    webRTC: { url: `https://mock.invalid/${uid}/webRTC/publish` },
    webRTCPlayback: { url: `https://mock.invalid/${uid}/webRTC/play` },
    status: null,
    meta: {},
  }
}

async function cloudflare(req, res, url) {
  await delay(args.cloudflareLatencyMs)
  const m = url.pathname.match(/\/stream\/live_inputs(?:\/([0-9a-f]{32}))?$/)
  if (!m) return send(res, 404, { success: false, errors: [{ message: 'mock: unknown route' }] })
  const uid = m[1]
  if (req.method === 'POST' && !uid) {
    count('cloudflare POST live_inputs')
    return send(res, 200, { success: true, result: liveInput(hex(16)) })
  }
  if (req.method === 'GET' && uid) {
    count('cloudflare GET live_input')
    return send(res, 200, { success: true, result: liveInput(uid) })
  }
  if (req.method === 'PUT' && uid) {
    count('cloudflare PUT live_input')
    return send(res, 200, { success: true, result: liveInput(uid) })
  }
  if (req.method === 'DELETE' && uid) {
    count('cloudflare DELETE live_input')
    return send(res, 200, { success: true, result: null })
  }
  return send(res, 405, { success: false })
}

function stripeError(res, status, message) {
  send(res, status, { error: { type: 'invalid_request_error', message } })
}

async function stripe(req, res, url, body) {
  await delay(args.stripeLatencyMs)
  const form = new URLSearchParams(body)
  if (req.method === 'POST' && url.pathname === '/v1/payment_intents') {
    count('stripe create payment_intent')
    const id = `pi_mock_${hex(12)}`
    const metadata = {}
    for (const [k, v] of form) {
      const mk = k.match(/^metadata\[(.+)\]$/)
      if (mk) metadata[mk[1]] = v
    }
    const pi = {
      id,
      object: 'payment_intent',
      amount: Number(form.get('amount')),
      currency: form.get('currency'),
      capture_method: form.get('capture_method') || 'automatic',
      client_secret: `${id}_secret_${hex(8)}`,
      status: 'requires_payment_method',
      metadata,
      livemode: false,
    }
    paymentIntents.set(id, pi)
    return send(res, 200, pi)
  }
  // The webhook lists a PaymentIntent's charges to spot an earlier decline
  // before claiming stock. A load-test card is never declined: no charges.
  if (req.method === 'GET' && url.pathname === '/v1/charges') {
    count('stripe list charges')
    return send(res, 200, { object: 'list', data: [], has_more: false, url: '/v1/charges' })
  }
  const m = url.pathname.match(/^\/v1\/payment_intents\/(pi_[A-Za-z0-9_]+?)(?:\/(capture|cancel))?$/)
  if (!m) return stripeError(res, 404, 'mock: unknown route')
  const [, id, action] = m
  const pi = paymentIntents.get(id) || { id, object: 'payment_intent', status: 'requires_capture', amount: 0, currency: 'gbp', metadata: {} }
  paymentIntents.set(id, pi)
  if (req.method === 'GET') {
    count('stripe retrieve payment_intent')
    return send(res, 200, pi)
  }
  if (action === 'capture') {
    count('stripe capture')
    pi.status = 'succeeded'
    return send(res, 200, pi)
  }
  if (action === 'cancel') {
    count('stripe cancel')
    pi.status = 'canceled'
    return send(res, 200, pi)
  }
  return stripeError(res, 405, 'mock: unsupported')
}

// Totals since start, for checking a run afterwards.
function control(req, res, url) {
  if (url.pathname === '/__mock/stats') {
    return send(res, 200, { uptimeSeconds: Math.round((Date.now() - startedAt) / 1000), totals: Object.fromEntries(counts) })
  }
  return send(res, 404, {})
}

http
  .createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', async () => {
      const url = new URL(req.url, 'http://mock')
      try {
        if (url.pathname.startsWith('/__mock/')) return control(req, res, url)
        if (url.pathname.startsWith('/client/v4/')) return await cloudflare(req, res, url)
        if (url.pathname.startsWith('/v1/')) return await stripe(req, res, url, body)
        send(res, 404, { error: 'mock: unknown service' })
      } catch (error) {
        send(res, 500, { error: String(error) })
      }
    })
  })
  .listen(args.port, () => {
    console.log(`Mock Stripe + Cloudflare listening on http://127.0.0.1:${args.port}`)
  })

setInterval(() => {
  if (!perMinute.size) return
  const line = [...perMinute].map(([k, v]) => `${k}: ${v}/min`).join('  |  ')
  console.log(`[mock] ${line}`)
  perMinute.clear()
}, 60_000).unref()
