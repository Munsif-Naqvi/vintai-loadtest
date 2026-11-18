// Step 4: creates test suppliers (Verified), buyers and published listings
// in the TEST project. Safe to re-run: it only adds what is missing.
//
//   node loadtest/scripts/seed.mjs --suppliers 1000 --buyers 500 --listings-per-supplier 10
import { loadEnv, parseArgs, writeJson, mapLimit, EMAIL_DOMAIN, pick } from '../lib/env.mjs'
import { serviceClient, selectAll, chunk } from '../lib/supabase.mjs'

const args = parseArgs({ suppliers: 100, buyers: 200, listingsPerSupplier: 10, stock: 50, concurrency: 8 })
const env = loadEnv()
const db = serviceClient()

const BRANDS = ['Nike', 'Adidas', "Levi's", 'Carhartt', 'Ralph Lauren', 'Tommy Hilfiger', 'The North Face', 'Champion', 'Wrangler', 'Lacoste']
const CATEGORIES = ['Shirts & T-Shirts', 'Bottoms & Trousers', 'Fleeces & Knitwears', 'Jackets & Coats', 'Sweatshirts & Hoodies', 'Shorts', 'Others']
const GRADES = ['A', 'B', 'C']

const pad = (n) => String(n).padStart(5, '0')
const emailFor = (role, n) => `${role}-${pad(n)}@${EMAIL_DOMAIN}`

async function existingUsers() {
  const byEmail = new Map()
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw new Error(`listUsers: ${error.message}`)
    for (const u of data.users) if (u.email?.endsWith(`@${EMAIL_DOMAIN}`)) byEmail.set(u.email, u.id)
    if (data.users.length < 1000) return byEmail
  }
}

async function ensureUsers(role, count, known) {
  const wanted = Array.from({ length: count }, (_, i) => emailFor(role, i + 1))
  const toCreate = wanted.filter((e) => !known.has(e))
  let done = 0
  await mapLimit(toCreate, args.concurrency, async (email) => {
    for (let attempt = 1; ; attempt++) {
      const { data, error } = await db.auth.admin.createUser({
        email,
        password: env.password,
        email_confirm: true,
        user_metadata: {
          role: role === 'supplier' ? 'supplier' : 'reseller',
          display_name: `${role === 'supplier' ? 'LT Supplier' : 'LT Buyer'} ${email.slice(role.length + 1, role.length + 6)}`,
        },
      })
      if (!error) {
        known.set(email, data.user.id)
        break
      }
      if (attempt >= 5) throw new Error(`createUser ${email}: ${error.message}`)
      await new Promise((r) => setTimeout(r, 1000 * attempt))
    }
    if (++done % 100 === 0) console.log(`  ${role}s created: ${done}/${toCreate.length}`)
  })
  return wanted.map((email) => ({ email, id: known.get(email) }))
}

console.log(`Seeding project ${env.projectRef}: ${args.suppliers} suppliers, ${args.buyers} buyers, ${args.listingsPerSupplier} listings each`)
const known = await existingUsers()
const suppliers = await ensureUsers('supplier', args.suppliers, known)
const buyers = await ensureUsers('buyer', args.buyers, known)

// Suppliers must be Verified to go live and present.
for (const ids of chunk(suppliers.map((s) => s.id), 200)) {
  const { error } = await db.from('users').update({ supplier_verification_status: 'Verified' }).in('id', ids)
  if (error) throw new Error(`verify suppliers: ${error.message}`)
}
console.log(`  ${suppliers.length} suppliers verified`)

const listings = {}
for (const ids of chunk(suppliers.map((s) => s.id), 100)) {
  const rows = await selectAll(() => db.from('listings').select('id, supplier_id, available_quantity').in('supplier_id', ids).eq('status', 'Published'))
  for (const r of rows) (listings[r.supplier_id] ||= []).push({ id: r.id, stock: r.available_quantity })
}

const newRows = []
for (const s of suppliers) {
  const have = listings[s.id]?.length || 0
  for (let i = have; i < args.listingsPerSupplier; i++) {
    const brand = pick(BRANDS)
    const category = pick(CATEGORIES)
    newRows.push({
      supplier_id: s.id,
      title: `${brand} ${category} bale ${i + 1}`,
      description: `Load-test listing. Mixed ${brand} ${category.toLowerCase()}, sorted and graded.`,
      brand,
      category,
      pieces_per_bale: 25 + Math.floor(Math.random() * 75),
      price: 80 + Math.floor(Math.random() * 400),
      available_quantity: args.stock,
      status: 'Published',
      declared_grade: pick(GRADES),
    })
  }
}
let inserted = 0
for (const rows of chunk(newRows, 500)) {
  const { data, error } = await db.from('listings').insert(rows).select('id, supplier_id, available_quantity')
  if (error) throw new Error(`insert listings: ${error.message}`)
  for (const r of data) (listings[r.supplier_id] ||= []).push({ id: r.id, stock: r.available_quantity })
  inserted += data.length
  if (inserted % 5000 === 0) console.log(`  listings inserted: ${inserted}/${newRows.length}`)
}
console.log(`  ${inserted} listings inserted (${Object.values(listings).flat().length} total)`)

writeJson('users.json', { suppliers, buyers })
writeJson('listings.json', listings)
console.log('Done. Wrote loadtest/out/users.json and loadtest/out/listings.json')
