// Resets the local demo database for the supplier tutorial capture
// (scripts/capture-tutorial.mjs). Everything is fictional and local.
//
//   node shotcraft/stage/tutorial-state.mjs     (from demo/, after `npm run seed`)
//
// Northern Rag Co. ends up with: no live or scheduled sessions, its seeded
// listings (minus any leather bale from earlier runs), and five older orders
// numbered VNT-1001..1005, so the order placed during the tutorial is VNT-1006.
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

export const TUTORIAL_LISTING = 'Leather bombers & flight jackets, 80s–90s'

const must = (label, { data, error }) => {
  if (error) fail(`${label}: ${error.message}`)
  return data
}

function sql(query) {
  return execFileSync('docker', ['exec', '-i', 'supabase_db_vintai-project', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tA'], { input: query }).toString()
}

// Leather bales from the promo or an earlier tutorial run, and every session.
sql(`
  begin;
  delete from public.orders o using public.listings l
    where o.listing_id = l.id and l.supplier_id = '${supplierId}';
  delete from public.live_sessions where supplier_id = '${supplierId}';
  delete from public.listings
    where supplier_id = '${supplierId}' and (title ilike '%leather%');
  commit;`)

const listings = must('listings', await db.from('listings').select('id, title').eq('supplier_id', supplierId))
const byTitle = (start) => listings.find((l) => l.title.startsWith(start)) ?? fail(`no listing ${start}`)

const { data: userPage } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 })
const idOf = (key) => userPage.users.find((u) => u.email === `${key}@demo.vintai.invalid`)?.id ?? fail(`no buyer ${key} (run live-state.mjs once)`)
const BUYERS = {
  rewind: { id: buyerId, recipient_name: 'Sam Patel', address: '14 Brick Lane', city: 'London', postal_code: 'E1 6RF' },
  attic: { id: idOf('attic'), recipient_name: 'Jo Clarke', address: '22 Oldham Street', city: 'Manchester', postal_code: 'M4 1HN' },
  thread: { id: idOf('thread'), recipient_name: 'Ade Okafor', address: '9 Stokes Croft', city: 'Bristol', postal_code: 'BS1 3QY' },
  loop: { id: idOf('loop'), recipient_name: 'Mia Rowe', address: '41 Call Lane', city: 'Leeds', postal_code: 'LS1 6AB' },
}

sql(`select setval('public.orders_order_number_seq', 1000, true);`)
const now = Date.now()
const ORDERS = [
  // oldest first, so the numbers rise with time
  ['attic', byTitle('Branded fleece'), 310, 'Completed', 140],
  ['loop', byTitle('Ralph'), 360, 'Completed', 96],
  ['rewind', byTitle('Carhartt'), 540, 'Shipped', 48],
  ['thread', byTitle('Nike'), 390, 'Shipped', 20],
  ['attic', byTitle("Levi's"), 420, 'Paid', 3],
]
for (const [i, [who, listing, price, status, hours]] of ORDERS.entries()) {
  const b = BUYERS[who]
  const at = new Date(now - hours * 3600e3).toISOString()
  must('order', await db.from('orders').insert({
    listing_id: listing.id, buyer_id: b.id, quantity: 1, unit_price: price, total_price: price,
    listing_title: listing.title, status, stripe_payment_intent_id: `pi_tut_${i}`,
    inventory_claimed_at: at, created_at: at,
    recipient_name: b.recipient_name, phone: '+44 7700 900' + String(200 + i), address: b.address, city: b.city,
    postal_code: b.postal_code, country: 'GB', address_recognized: true,
  }))
}

fs.writeFileSync(path.join(HERE, 'tutorial-state.json'), JSON.stringify({ supplierId, buyerId, buyers: BUYERS }, null, 2))
console.log('Tutorial state ready')
