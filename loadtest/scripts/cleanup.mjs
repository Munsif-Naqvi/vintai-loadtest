// Ends every live session the load test started (always safe), and with
// --delete-orders removes the orders the test buyers created.
// Only rows belonging to @loadtest.vintai.invalid accounts are touched.
//
//   node loadtest/scripts/cleanup.mjs
//   node loadtest/scripts/cleanup.mjs --delete-orders
import { loadEnv, parseArgs, readJson } from '../lib/env.mjs'
import { serviceClient, chunk } from '../lib/supabase.mjs'

const args = parseArgs({ deleteOrders: false })
const env = loadEnv()
const db = serviceClient()
const users = readJson('users.json')

console.log(`Cleaning up load-test data in project ${env.projectRef}`)
let ended = 0
for (const ids of chunk(users.suppliers.map((s) => s.id), 200)) {
  const { data, error } = await db
    .from('live_sessions')
    .update({ status: 'Ended', ended_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .in('supplier_id', ids)
    .in('status', ['Scheduled', 'Live'])
    .select('id')
  if (error) throw new Error(error.message)
  ended += data.length
  if (data.length) {
    const sessionIds = data.map((r) => r.id)
    await db.from('presentations').update({ ended_at: new Date().toISOString() }).in('live_session_id', sessionIds).is('ended_at', null)
    await db.from('live_session_viewers').delete().in('live_session_id', sessionIds)
  }
}
console.log(`  ended ${ended} live sessions`)

if (args.deleteOrders) {
  let deleted = 0
  for (const ids of chunk(users.buyers.map((b) => b.id), 200)) {
    const { data, error } = await db.from('orders').delete().in('buyer_id', ids).select('id')
    if (error) throw new Error(`delete orders: ${error.message}`)
    deleted += data.length
  }
  console.log(`  deleted ${deleted} orders`)
}
