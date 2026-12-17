// Puts the local demo database into the "mid-broadcast" state the promo films:
// Northern Rag Co. is live, presenting a leather-jacket bale that VintAI has
// just graded, and the buyer has two orders. Everything is fictional and is
// written straight to the local Supabase (no Cloudflare, Stripe or OpenAI).
//
//   node shotcraft/stage/live-state.mjs          (from demo/, after `npm run seed`)
//
// Writes shotcraft/stage/state.json with the ids the capture script needs.
// Keeps the broadcast heartbeat fresh while it runs if passed --heartbeat.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { serviceClient, fail, OUT_DIR } from '../../lib/env.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const db = serviceClient()
const accounts = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'accounts.json'), 'utf8'))
const supplierId = accounts.suppliers.northern.id
const buyerId = accounts.buyer.id

const must = (label, { data, error }) => {
  if (error) fail(`${label}: ${error.message}`)
  return data
}

// The camera photos show a leather bomber, so the bale on air is a leather one.
const LEATHER = {
  title: 'Vintage leather jackets, bombers & flight',
  description: '15 leather bombers and flight jackets, mostly 80s and 90s. Soft hides, working zips, honest creasing.',
  brand: 'Mixed',
  category: 'Jackets & Coats',
  pieces_per_bale: 15,
  price: 690,
  declared_grade: 'B',
  available_quantity: 4,
  status: 'Published',
}

let leather = must('find leather', await db.from('listings').select('id').eq('supplier_id', supplierId).eq('title', LEATHER.title).maybeSingle())
if (!leather) {
  leather = must('insert leather', await db.from('listings').insert({ ...LEATHER, supplier_id: supplierId }).select('id').single())
  for (const [i, name] of ['leather-front.jpg', 'leather-detail.jpg'].entries()) {
    const storagePath = `${leather.id}/demo-${i + 1}.jpg`
    must('upload', await db.storage.from('listing-media').upload(storagePath, fs.readFileSync(path.join(HERE, 'photos', name)), { contentType: 'image/jpeg', upsert: true }))
    must('media row', await db.from('listing_media').insert({ listing_id: leather.id, storage_path: storagePath, is_cover: i === 0 }))
  }
} else {
  must('reset leather', await db.from('listings').update(LEATHER).eq('id', leather.id))
}

const supplierListings = must('listings', await db.from('listings').select('id, title').eq('supplier_id', supplierId))

// Close earlier staged sessions so only one is live.
must('close old', await db.from('live_sessions').update({ status: 'Ended', ended_at: new Date().toISOString() }).eq('supplier_id', supplierId).eq('status', 'Live'))

const DEFECTS = [
  { type: 'scuff', location: 'Cuffs', description: 'Light scuffing on both cuffs', severity: 'minor' },
  { type: 'other', location: 'Elbows', description: 'Natural creasing at the elbows', severity: 'minor' },
]

const now = Date.now()
const iso = (ms) => new Date(ms).toISOString()
const session = must('session', await db.from('live_sessions').insert({
  supplier_id: supplierId,
  title: 'Leather & workwear drop',
  status: 'Live',
  scheduled_start_at: iso(now - 12 * 60e3),
  started_at: iso(now - 11 * 60e3),
  broadcast_started_at: iso(now - 10 * 60e3),
  broadcast_last_seen_at: iso(now),
  scheduled_time_zone: 'Europe/London',
  // Never played: the promo draws the camera picture over the player.
  webrtc_playback_url: 'https://stream.invalid/webrtc/play',
}).select('id').single())

const others = supplierListings.filter((l) => l.id !== leather.id)
must('selected', await db.from('live_session_selected_listings').insert([leather, ...others].map((l) => ({ live_session_id: session.id, listing_id: l.id }))))

// An earlier bale was shown first, then the leather one.
const opener = others.find((l) => l.title.startsWith('Nike')) ?? others[0]
must('opener', await db.from('presentations').insert({ live_session_id: session.id, listing_id: opener.id, started_at: iso(now - 8 * 60e3), ended_at: iso(now - 3 * 60e3) }))
const presentation = must('presentation', await db.from('presentations').insert({ live_session_id: session.id, listing_id: leather.id, started_at: iso(now - 3 * 60e3) }).select('id').single())

const grading = must('grading', await db.from('grading_jobs').insert({
  presentation_id: presentation.id,
  status: 'Completed',
  observed_grade: 'B',
  confidence: 0.92,
  verification_result: 'Match',
  verification_reason: 'Wear is consistent with the declared Grade B.',
  assessment_status: 'assessable',
  assessment: 'Supple hide with even patina. Creasing at the elbows and light scuffs on the cuffs; lining intact.',
  defects_found: DEFECTS,
  model: 'demo',
  prompt_version: 'demo',
  started_at: iso(now - 70e3),
  completed_at: iso(now - 55e3),
}).select('id').single())

// A few more fictional resellers, so the supplier's Orders page has a real
// mix of buyers and statuses (the buyer from seed.mjs bought the leather bale).
const EXTRA_BUYERS = [
  { key: 'attic', name: 'Attic Rail Vintage', city: 'Manchester', postal_code: 'M4 1HN', address: '22 Oldham Street', recipient_name: 'Jo Clarke' },
  { key: 'thread', name: 'Brick & Thread', city: 'Bristol', postal_code: 'BS1 3QY', address: '9 Stokes Croft', recipient_name: 'Ade Okafor' },
  { key: 'loop', name: 'Loop Resale Co.', city: 'Leeds', postal_code: 'LS1 6AB', address: '41 Call Lane', recipient_name: 'Mia Rowe' },
]
const { data: userPage } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 })
const buyers = { rewind: { id: buyerId, recipient_name: 'Sam Patel', address: '14 Brick Lane', city: 'London', postal_code: 'E1 6RF' } }
for (const b of EXTRA_BUYERS) {
  const email = `${b.key}@demo.vintai.invalid`
  let id = userPage.users.find((u) => u.email === email)?.id
  if (!id) {
    const { data, error } = await db.auth.admin.createUser({ email, password: 'Demo-Only-Password-1!', email_confirm: true, user_metadata: { role: 'reseller', display_name: b.name } })
    if (error) fail(`create ${email}: ${error.message}`)
    id = data.user.id
  }
  must('buyer name', await db.from('users').update({ display_name: b.name }).eq('id', id))
  buyers[b.key] = { ...b, id }
}

const byTitle = (start) => supplierListings.find((l) => l.title.startsWith(start))
const heroListing = byTitle('Carhartt')
const ORDERS = [
  // [buyer, listing, price, status, age in hours]; newest first on the page.
  ['rewind', leather, 690, 'Paid', 0.01],
  ['attic', byTitle("Levi's"), 420, 'Paid', 3],
  ['thread', byTitle('Nike'), 390, 'Shipped', 20],
  ['rewind', heroListing, 540, 'Shipped', 48],
  ['loop', byTitle('Ralph'), 360, 'Completed', 96],
  ['attic', byTitle('Branded fleece'), 310, 'Completed', 140],
]
must('clear orders', await db.from('orders').delete().in('buyer_id', Object.values(buyers).map((b) => b.id)))
for (const [i, [who, listing, price, status, hours]] of ORDERS.entries()) {
  const b = buyers[who]
  const at = iso(now - hours * 3600e3)
  must('order', await db.from('orders').insert({
    listing_id: listing.id, buyer_id: b.id, quantity: 1, unit_price: price, total_price: price,
    listing_title: listing.title ?? LEATHER.title, status, stripe_payment_intent_id: `pi_demo_${i}`,
    inventory_claimed_at: at, created_at: at,
    recipient_name: b.recipient_name, phone: '+44 7700 900' + String(100 + i), address: b.address, city: b.city,
    postal_code: b.postal_code, country: 'GB', address_recognized: true,
  }))
}

// Buyers get the item and the grade from the live room, not the database.
// With the local Worker running (live-rooms: npx wrangler dev), publish both.
const ROOMS = process.env.LIVE_ROOMS_URL
const ROOMS_SECRET = process.env.LIVE_ROOMS_PUBLISH_SECRET
async function publish(event) {
  const res = await fetch(`${ROOMS}/rooms/${session.id}/events`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ROOMS_SECRET}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ...event, at: new Date().toISOString() }),
  })
  if (!res.ok) fail(`publish ${event.type}: ${res.status} ${await res.text()}`)
}
if (ROOMS && ROOMS_SECRET) {
  await publish({
    type: 'grading',
    grading: {
      status: 'result',
      presentationId: presentation.id,
      gradingJobId: grading.id,
      result: {
        status: 'Completed', observed_grade: 'B', assessment_status: 'assessable', confidence: 0.92,
        assessment: 'Supple hide with even patina. Creasing at the elbows and light scuffs on the cuffs; lining intact.',
        defects_found: DEFECTS, uncertainty_reason: null, verification_result: 'Match',
        verification_reason: 'Wear is consistent with the declared Grade B.', failure_reason: null,
      },
    },
  })
  console.log('Published the grade to the live room')
}

const state = { sessionId: session.id, presentationId: presentation.id, gradingJobId: grading.id, leatherListingId: leather.id, heroListingId: heroListing.id, supplierId, buyerId }
fs.writeFileSync(path.join(HERE, 'state.json'), JSON.stringify(state, null, 2))
console.log('Staged live session', session.id)

if (process.argv.includes('--heartbeat')) {
  console.log('Keeping the broadcast heartbeat fresh (Ctrl+C to stop)')
  setInterval(async () => {
    const { error } = await db.from('live_sessions').update({ broadcast_last_seen_at: new Date().toISOString() }).eq('id', session.id)
    if (error) console.error(error.message)
  }, 5000)
}
