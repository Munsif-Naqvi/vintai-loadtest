// Hides the load-test accounts and listings while you record, so only the
// curated demo data shows. Reversible: --restore puts everything back.
//
//   node loadtest-data.mjs --hide
//   node loadtest-data.mjs --restore
//
// Only touches @loadtest.vintai.invalid accounts. The ids it changed are kept
// in demo/out/hidden-loadtest.json so --restore changes exactly those back.
import fs from 'node:fs'
import path from 'node:path'
import { loadEnv, serviceClient, hasFlag, fail, OUT_DIR } from './lib/env.mjs'

const LOADTEST_DOMAIN = 'loadtest.vintai.invalid'
const STATE_FILE = path.join(OUT_DIR, 'hidden-loadtest.json')
const env = loadEnv()
const db = serviceClient()

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n))

async function loadtestSupplierIds() {
  const ids = []
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) fail(`listUsers: ${error.message}`)
    for (const u of data.users) {
      if (u.email?.endsWith(`@${LOADTEST_DOMAIN}`) && u.user_metadata?.role === 'supplier') ids.push(u.id)
    }
    if (data.users.length < 1000) return ids
  }
}

async function hide() {
  if (fs.existsSync(STATE_FILE)) fail('Load-test data is already hidden (demo/out/hidden-loadtest.json exists). Run --restore first.')
  const supplierIds = await loadtestSupplierIds()
  console.log(`Hiding load-test data in ${env.projectRef}: ${supplierIds.length} suppliers`)

  const listings = []
  for (const ids of chunk(supplierIds, 100)) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db
        .from('listings')
        .select('id, status')
        .in('supplier_id', ids)
        .in('status', ['Published', 'OutOfStock'])
        .range(from, from + 999)
      if (error) fail(`read listings: ${error.message}`)
      listings.push(...data)
      if (data.length < 1000) break
    }
  }

  // Save first, so a failure part-way can still be restored.
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.writeFileSync(STATE_FILE, JSON.stringify({ project: env.projectRef, supplierIds, listings }))

  for (const ids of chunk(listings.map((l) => l.id), 200)) {
    const { error } = await db.from('listings').update({ status: 'Archived' }).in('id', ids)
    if (error) fail(`archive listings: ${error.message}`)
  }
  for (const ids of chunk(supplierIds, 200)) {
    const { error } = await db.from('users').update({ supplier_verification_status: 'Pending' }).in('id', ids)
    if (error) fail(`unverify suppliers: ${error.message}`)
  }
  const { error } = await db
    .from('live_sessions')
    .update({ status: 'Expired' })
    .in('status', ['Live', 'Scheduled'])
    .in('supplier_id', supplierIds.slice(0, 1000))
  if (error) console.log(`  ⚠ could not close load-test sessions: ${error.message}`)
  console.log(`Done: ${listings.length} listings archived, ${supplierIds.length} suppliers hidden from the directory.`)
}

async function restore() {
  if (!fs.existsSync(STATE_FILE)) fail('Nothing to restore (demo/out/hidden-loadtest.json not found).')
  const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
  if (state.project !== env.projectRef) fail(`The saved state is for project ${state.project}, not ${env.projectRef}.`)
  for (const status of ['Published', 'OutOfStock']) {
    const ids = state.listings.filter((l) => l.status === status).map((l) => l.id)
    for (const part of chunk(ids, 200)) {
      const { error } = await db.from('listings').update({ status }).in('id', part)
      if (error) fail(`restore listings: ${error.message}`)
    }
  }
  for (const ids of chunk(state.supplierIds, 200)) {
    const { error } = await db.from('users').update({ supplier_verification_status: 'Verified' }).in('id', ids)
    if (error) fail(`re-verify suppliers: ${error.message}`)
  }
  fs.renameSync(STATE_FILE, STATE_FILE.replace('.json', `.restored-${Date.now()}.json`))
  console.log(`Restored ${state.listings.length} listings and ${state.supplierIds.length} suppliers.`)
}

if (hasFlag('hide')) await hide()
else if (hasFlag('restore')) await restore()
else fail('Use --hide or --restore.')
