// Creates the curated demo accounts and listings, or restores them before a take.
//
//   node seed.mjs           create whatever is missing (safe to re-run)
//   node seed.mjs --reset   also restore stock and close leftover live sessions
import fs from 'node:fs'
import path from 'node:path'
import { loadEnv, serviceClient, hasFlag, fail, EMAIL_DOMAIN, PHOTOS_DIR, OUT_DIR } from './lib/env.mjs'
import { BUYER, SUPPLIERS } from './data.mjs'

const env = loadEnv()
const db = serviceClient()
const reset = hasFlag('reset')

const emailFor = (key) => `${key}@${EMAIL_DOMAIN}`

async function existingUsers() {
  const byEmail = new Map()
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) fail(`listUsers: ${error.message}`)
    for (const u of data.users) if (u.email?.endsWith(`@${EMAIL_DOMAIN}`)) byEmail.set(u.email, u.id)
    if (data.users.length < 1000) return byEmail
  }
}

async function ensureUser(known, key, role, displayName) {
  const email = emailFor(key)
  let id = known.get(email)
  if (!id) {
    const { data, error } = await db.auth.admin.createUser({
      email,
      password: env.password,
      email_confirm: true,
      user_metadata: { role, display_name: displayName },
    })
    if (error) fail(`createUser ${email}: ${error.message}`)
    id = data.user.id
    console.log(`  created ${role} ${displayName}`)
  }
  // The signup trigger creates the profile; keep the name in step with data.mjs.
  const patch = { display_name: displayName }
  if (role === 'supplier') patch.supplier_verification_status = 'Verified'
  const { error } = await db.from('users').update(patch).eq('id', id)
  if (error) fail(`update profile ${email}: ${error.message}`)
  return { email, id }
}

function photosFor(key) {
  return ['', '-2', '-3', '-4']
    .map((suffix) => path.join(PHOTOS_DIR, `${key}${suffix}.jpg`))
    .filter((file) => fs.existsSync(file))
}

async function ensureMedia(listingId, key) {
  const { data: existing, error } = await db.from('listing_media').select('id').eq('listing_id', listingId)
  if (error) fail(`read media: ${error.message}`)
  if (existing.length) return 0
  const files = photosFor(key)
  for (const [i, file] of files.entries()) {
    // The listing-media bucket's RLS keys on the first path segment being the listing id.
    const storagePath = `${listingId}/demo-${i + 1}.jpg`
    const { error: upErr } = await db.storage
      .from('listing-media')
      .upload(storagePath, fs.readFileSync(file), { contentType: 'image/jpeg', upsert: true })
    if (upErr) fail(`upload ${file}: ${upErr.message}`)
    const { error: rowErr } = await db
      .from('listing_media')
      .insert({ listing_id: listingId, storage_path: storagePath, is_cover: i === 0 })
    if (rowErr) fail(`media row: ${rowErr.message}`)
  }
  return files.length
}

async function ensureListing(supplierId, l) {
  const status = l.qty > 0 ? 'Published' : 'OutOfStock'
  const row = {
    supplier_id: supplierId,
    title: l.title,
    description: l.description,
    brand: l.brand,
    category: l.category,
    pieces_per_bale: l.pieces,
    price: l.price,
    declared_grade: l.grade,
  }
  const { data: found, error } = await db
    .from('listings')
    .select('id')
    .eq('supplier_id', supplierId)
    .eq('title', l.title)
    .maybeSingle()
  if (error) fail(`read listing: ${error.message}`)

  let id = found?.id
  if (!id) {
    const { data, error: insErr } = await db
      .from('listings')
      .insert({ ...row, available_quantity: l.qty, status })
      .select('id')
      .single()
    if (insErr) fail(`insert listing "${l.title}": ${insErr.message}`)
    id = data.id
  } else if (reset) {
    const { error: upErr } = await db.from('listings').update({ ...row, available_quantity: l.qty, status }).eq('id', id)
    if (upErr) fail(`reset listing "${l.title}": ${upErr.message}`)
  }
  const photos = await ensureMedia(id, l.key)
  if (!photosFor(l.key).length) console.log(`  ⚠ no photo for "${l.title}" (add photos/${l.key}.jpg and re-run)`)
  return { id, photos }
}

async function closeLeftoverSessions(supplierIds) {
  const { data, error } = await db
    .from('live_sessions')
    .select('id, status, started_at')
    .in('supplier_id', supplierIds)
    .in('status', ['Live', 'Scheduled'])
  if (error) fail(`read sessions: ${error.message}`)
  for (const s of data) {
    const now = new Date().toISOString()
    const patch = s.status === 'Live' ? { status: 'Ended', ended_at: now } : { status: 'Expired' }
    const { error: upErr } = await db.from('live_sessions').update(patch).eq('id', s.id)
    if (upErr) console.log(`  ⚠ could not close session ${s.id}: ${upErr.message}`)
  }
  if (data.length) console.log(`  closed ${data.length} leftover live session(s)`)
}

// The migrations only add storage policies; the buckets themselves are created
// in the dashboard. Create any that are missing: listing photos are public,
// grading frames are private (the grader reads them through signed URLs).
async function ensureBuckets() {
  const { data, error } = await db.storage.listBuckets()
  if (error) fail(`list buckets: ${error.message}`)
  const have = new Set(data.map((b) => b.id))
  for (const [id, isPublic] of [['listing-media', true], ['grading-job-media', false]]) {
    if (have.has(id)) continue
    const { error: createErr } = await db.storage.createBucket(id, { public: isPublic })
    if (createErr) fail(`create bucket ${id}: ${createErr.message}`)
    console.log(`  created storage bucket ${id} (${isPublic ? 'public' : 'private'})`)
  }
}

console.log(`${reset ? 'Resetting' : 'Seeding'} demo data in project ${env.projectRef}`)
await ensureBuckets()
const known = await existingUsers()

const buyer = await ensureUser(known, BUYER.key, 'reseller', BUYER.displayName)
const accounts = { buyer: { ...buyer, password: env.password }, suppliers: {} }
let heroListingId = null

for (const s of SUPPLIERS) {
  const user = await ensureUser(known, s.key, 'supplier', s.displayName)
  accounts.suppliers[s.key] = { ...user, password: env.password, hero: Boolean(s.hero) }
  for (const l of s.listings) {
    const { id } = await ensureListing(user.id, l)
    if (l.hero) heroListingId = id
  }
  console.log(`  ${s.displayName}: ${s.listings.length} listings`)
}

if (reset) await closeLeftoverSessions(Object.values(accounts.suppliers).map((s) => s.id))

fs.mkdirSync(OUT_DIR, { recursive: true })
fs.writeFileSync(path.join(OUT_DIR, 'accounts.json'), JSON.stringify({ ...accounts, heroListingId }, null, 2))
console.log('Done. Wrote demo/out/accounts.json')
