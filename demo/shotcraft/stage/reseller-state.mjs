// Stages the local demo database for the reseller tutorial capture
// (scripts/capture-reseller.mjs). Everything is fictional and local.
//
//   node shotcraft/stage/reseller-state.mjs     (from demo/, after the supplier
//                                                tutorial capture has run)
//
// Northern Rag Co. is live, presenting its leather bale (from the supplier
// tutorial), already graded B (Match). Rewind Vintage Store (the reseller we
// follow) has two earlier orders: one Shipped and one Completed. The order
// placed in the tutorial (the leather bale) is added by the capture script.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { serviceClient, fail, OUT_DIR } from '../../lib/env.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const db = serviceClient()
const accounts = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'accounts.json'), 'utf8'))
const supplierId = accounts.suppliers.northern.id
const buyerId = accounts.buyer.id
const LEATHER_TITLE = 'Leather bombers & flight jackets, 80s–90s'

const must = (label, { data, error }) => {
  if (error) fail(`${label}: ${error.message}`)
  return data
}
const sql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_vintai-project', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tA'], { input: q }).toString()

const leather = must('leather', await db.from('listings').select('id, title, price').eq('supplier_id', supplierId).eq('title', LEATHER_TITLE).maybeSingle())
if (!leather) fail('Run the supplier tutorial capture first (it creates the leather listing).')

// Rewind's orders: only the two history orders below, plus nothing else.
sql(`
  begin;
  delete from public.listing_reviews where buyer_id = '${buyerId}';
  delete from public.supplier_reviews where buyer_id = '${buyerId}';
  delete from public.orders where buyer_id = '${buyerId}';
  delete from public.live_sessions where supplier_id = '${supplierId}';
  update public.listings set available_quantity = 3 where id = '${leather.id}';
  -- History orders become VNT-1007 and VNT-1008; the tutorial's order VNT-1009.
  select setval('public.orders_order_number_seq', 1006, true);
  commit;`)

const listings = must('listings', await db.from('listings').select('id, title, price').eq('supplier_id', supplierId))
const byTitle = (start) => listings.find((l) => l.title.startsWith(start)) ?? fail(`no listing ${start}`)
const ship = { recipient_name: 'Sam Patel', address: '14 Brick Lane', city: 'London', postal_code: 'E1 6RF', country: 'GB', address_recognized: true, phone: '+44 7700 900123' }
const now = Date.now()
const iso = (ms) => new Date(ms).toISOString()
const HISTORY = [
  [byTitle('Ralph'), 'Completed', 9 * 24],
  [byTitle('Carhartt'), 'Shipped', 2 * 24],
]
for (const [i, [listing, status, hours]] of HISTORY.entries()) {
  const at = iso(now - hours * 3600e3)
  must('order', await db.from('orders').insert({
    listing_id: listing.id, buyer_id: buyerId, quantity: 1, unit_price: listing.price, total_price: listing.price,
    listing_title: listing.title, status, stripe_payment_intent_id: `pi_res_${i}`, inventory_claimed_at: at, created_at: at, ...ship,
  }))
}

// Live now: Northern Rag Co. presenting the leather bale, graded B (Match).
const session = must('session', await db.from('live_sessions').insert({
  id: 'cdb4c821-837f-44c3-937a-56c39912d2ef', // fixed, so cached pages keep pointing at it
  supplier_id: supplierId, title: 'Leather & workwear drop', status: 'Live',
  scheduled_start_at: iso(now - 9 * 60e3), started_at: iso(now - 9 * 60e3),
  broadcast_started_at: iso(now - 8 * 60e3), broadcast_last_seen_at: iso(now),
  scheduled_time_zone: 'Europe/London', cloudflare_stream_id: 'demo-tutorial',
  webrtc_playback_url: 'https://stream.invalid/webrtc/play',
}).select('id').single())
const others = listings.filter((l) => l.id !== leather.id)
must('selected', await db.from('live_session_selected_listings').insert([leather, ...others.slice(0, 3)].map((l) => ({ live_session_id: session.id, listing_id: l.id }))))
const presentation = must('presentation', await db.from('presentations').insert({ id: 'a0dac29e-3906-41d7-8f19-d6a1955502f1', live_session_id: session.id, listing_id: leather.id, started_at: iso(now - 4 * 60e3) }).select('id').single())
const DEFECTS = [
  { type: 'scuff', location: 'Cuffs', description: 'Light scuffing on both cuffs', severity: 'minor' },
  { type: 'other', location: 'Elbows', description: 'Natural creasing at the elbows', severity: 'minor' },
]
const RESULT = {
  status: 'Completed', observed_grade: 'B', assessment_status: 'assessable', confidence: 0.92,
  assessment: 'Supple hide with even patina. Creasing at the elbows and light scuffs on the cuffs; lining intact.',
  defects_found: DEFECTS, uncertainty_reason: null, verification_result: 'Match',
  verification_reason: 'Wear is consistent with the declared Grade B.', failure_reason: null,
}
const grading = must('grading', await db.from('grading_jobs').insert({
  presentation_id: presentation.id, ...RESULT, model: 'demo', prompt_version: 'demo',
  started_at: iso(now - 70e3), completed_at: iso(now - 55e3),
}).select('id').single())

// Buyers get the presented item and the grade from the live room.
const env = Object.fromEntries(fs.readFileSync(path.resolve(HERE, '../../../.env.local'), 'utf8').split('\n').filter((l) => /^LIVE_ROOMS_/.test(l)).map((l) => l.split('=')))
if (env.LIVE_ROOMS_URL && env.LIVE_ROOMS_PUBLISH_SECRET) {
  const res = await fetch(`${env.LIVE_ROOMS_URL}/rooms/${session.id}/events`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.LIVE_ROOMS_PUBLISH_SECRET}`, 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'grading', at: new Date().toISOString(), grading: { status: 'result', presentationId: presentation.id, gradingJobId: grading.id, result: RESULT } }),
  })
  console.log('Published the grade to the live room:', res.status)
}

fs.writeFileSync(path.join(HERE, 'reseller-state.json'), JSON.stringify({ supplierId, buyerId, sessionId: session.id, presentationId: presentation.id, leatherListingId: leather.id }, null, 2))
console.log('Reseller state ready; live session', session.id)
