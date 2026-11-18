// Step 5: signs in the test users and saves their sessions (access token
// for direct Supabase calls, cookie header for the Next.js app) to
// loadtest/out/sessions.json. Re-run before each test day: it skips users
// whose saved token is still valid for --min-valid-minutes.
//
//   node loadtest/scripts/login.mjs --suppliers 1000 --buyers 200
import { createServerClient } from '@supabase/ssr'
import fs from 'node:fs'
import path from 'node:path'
import { loadEnv, parseArgs, readJson, writeJson, OUT_DIR, sleep } from '../lib/env.mjs'

const args = parseArgs({ suppliers: 100000, buyers: 200, concurrency: 2, minValidMinutes: 90 })
const env = loadEnv({ needServiceRole: false })
const users = readJson('users.json')

const file = path.join(OUT_DIR, 'sessions.json')
const sessions = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}

const todo = [
  ...users.suppliers.slice(0, args.suppliers).map((u) => ({ ...u, role: 'supplier' })),
  ...users.buyers.slice(0, args.buyers).map((u) => ({ ...u, role: 'buyer' })),
].filter((u) => {
  const s = sessions[u.id]
  return !s || s.expiresAt * 1000 < Date.now() + args.minValidMinutes * 60_000
})

console.log(`${todo.length} users need a fresh session`)

async function signIn(user) {
  const jar = new Map()
  const client = createServerClient(env.supabaseUrl, env.anonKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  })
  const { data, error } = await client.auth.signInWithPassword({ email: user.email, password: env.password })
  if (error) throw error
  await sleep(50) // cookie writes happen just after the call resolves
  if (!jar.size) throw new Error('no auth cookie was produced')
  return {
    role: user.role,
    accessToken: data.session.access_token,
    expiresAt: data.session.expires_at,
    cookie: [...jar].map(([n, v]) => `${n}=${v}`).join('; '),
  }
}

let done = 0
let shortExpiryWarned = false
let next = 0
async function worker() {
  while (next < todo.length) {
    const user = todo[next++]
    for (let attempt = 1; ; attempt++) {
      try {
        sessions[user.id] = await signIn(user)
        const minutes = (sessions[user.id].expiresAt * 1000 - Date.now()) / 60_000
        if (minutes < args.minValidMinutes && !shortExpiryWarned) {
          shortExpiryWarned = true
          console.warn(
            `\n⚠ Tokens from this project expire after ~${Math.round(minutes)} minutes. ` +
              `Raise the JWT/access token expiry in the test project (see README step 1) or keep test runs shorter.\n`
          )
        }
        break
      } catch (error) {
        const status = error?.status
        if (status === 429 && attempt < 20) {
          console.warn(`  rate limited by Supabase Auth; waiting 30s (raise the sign-in rate limit, README step 1)`)
          await sleep(30_000)
          continue
        }
        if (attempt < 3) {
          await sleep(2000 * attempt)
          continue
        }
        console.error(`  ${user.email}: ${error.message}`)
        break
      }
    }
    if (++done % 50 === 0) {
      console.log(`  signed in ${done}/${todo.length}`)
      writeJson('sessions.json', sessions)
    }
  }
}
await Promise.all(Array.from({ length: args.concurrency }, worker))
writeJson('sessions.json', sessions)
console.log(`Done. ${Object.keys(sessions).length} sessions saved to loadtest/out/sessions.json`)
