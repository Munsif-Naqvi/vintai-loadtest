// Loads loadtest/.env.loadtest and refuses to run against anything that
// has not been explicitly confirmed as the throwaway test project.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const LOADTEST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const OUT_DIR = path.join(LOADTEST_DIR, 'out')
export const RESULTS_DIR = path.join(LOADTEST_DIR, 'results')

// Every seeded account uses this domain, so cleanup can never touch a real user.
export const EMAIL_DOMAIN = 'loadtest.vintai.invalid'

function parseEnvFile(file) {
  const values = {}
  if (!fs.existsSync(file)) return values
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq === -1) continue
    let value = trimmed.slice(eq + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    values[trimmed.slice(0, eq).trim()] = value
  }
  return values
}

let cached = null

export function loadEnv({ needServiceRole = true } = {}) {
  if (cached) return cached
  const file = process.env.LOADTEST_ENV_FILE || path.join(LOADTEST_DIR, '.env.loadtest')
  const values = { ...parseEnvFile(file), ...pickLoadtestVars(process.env) }

  const required = ['LOADTEST_SUPABASE_URL', 'LOADTEST_SUPABASE_ANON_KEY', 'LOADTEST_CONFIRM_PROJECT_REF']
  if (needServiceRole) required.push('LOADTEST_SUPABASE_SERVICE_ROLE_KEY')
  const missing = required.filter((k) => !values[k])
  if (missing.length) {
    fail(`Missing ${missing.join(', ')} in ${file}. Copy loadtest/.env.loadtest.example and fill it in.`)
  }

  const url = new URL(values.LOADTEST_SUPABASE_URL)
  const ref = url.hostname.split('.')[0]
  if (values.LOADTEST_CONFIRM_PROJECT_REF !== ref) {
    fail(
      `Safety check failed: LOADTEST_CONFIRM_PROJECT_REF is "${values.LOADTEST_CONFIRM_PROJECT_REF}" ` +
        `but the Supabase URL points at project "${ref}". Set it to the ref of your throwaway test project.`
    )
  }
  if (values.LOADTEST_FORBIDDEN_PROJECT_REF && values.LOADTEST_FORBIDDEN_PROJECT_REF === ref) {
    fail(`Safety check failed: "${ref}" is listed as LOADTEST_FORBIDDEN_PROJECT_REF (your real project).`)
  }

  cached = {
    supabaseUrl: values.LOADTEST_SUPABASE_URL.replace(/\/$/, ''),
    anonKey: values.LOADTEST_SUPABASE_ANON_KEY,
    serviceRoleKey: values.LOADTEST_SUPABASE_SERVICE_ROLE_KEY,
    projectRef: ref,
    // Several app servers can be listed, comma-separated; each simulated
    // person sticks to one of them, so no load balancer is needed.
    appUrls: (values.LOADTEST_APP_URL || 'http://localhost:3000').split(',').map((u) => u.trim().replace(/\/$/, '')).filter(Boolean),
    password: values.LOADTEST_PASSWORD || 'Loadtest-Only-Password-1!',
    // The live-rooms Worker the app under test publishes to (its
    // LIVE_ROOMS_URL); viewers connect to it.
    roomsUrl: (values.LOADTEST_ROOMS_URL || '').trim().replace(/\/$/, ''),
    stripeWebhookSecret: values.LOADTEST_STRIPE_WEBHOOK_SECRET || '',
  }
  return cached
}

export function pickAppUrl() {
  return pick(loadEnv({ needServiceRole: false }).appUrls)
}

function pickLoadtestVars(env) {
  return Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith('LOADTEST_')))
}

export function fail(message) {
  console.error(`\n✖ ${message}\n`)
  process.exit(1)
}

export function readJson(name) {
  const file = path.join(OUT_DIR, name)
  if (!fs.existsSync(file)) {
    fail(`${path.relative(process.cwd(), file)} not found. Run the earlier steps in loadtest/README.md first.`)
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

export function writeJson(name, data) {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.writeFileSync(path.join(OUT_DIR, name), JSON.stringify(data, null, 2))
}

// --flag value / --flag=value / --flag (boolean)
export function parseArgs(defaults) {
  const args = { ...defaults }
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (!token.startsWith('--')) continue
    let [key, value] = token.slice(2).split('=')
    if (value === undefined) {
      const next = argv[i + 1]
      if (next !== undefined && !next.startsWith('--')) {
        value = next
        i++
      } else {
        value = 'true'
      }
    }
    const camel = key.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    if (!(camel in defaults)) fail(`Unknown option --${key}`)
    const def = defaults[camel]
    args[camel] = typeof def === 'number' ? Number(value) : typeof def === 'boolean' ? value !== 'false' : value
  }
  return args
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const jitter = (ms, fraction = 0.2) => ms * (1 - fraction + Math.random() * fraction * 2)
export const pick = (list) => list[Math.floor(Math.random() * list.length)]

// Runs fn over items with at most `limit` in flight.
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}
