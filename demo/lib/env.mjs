// Loads demo/.env.demo and refuses to run against any project that has not
// been explicitly confirmed as the demo project.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

export const DEMO_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const PHOTOS_DIR = path.join(DEMO_DIR, 'photos')
export const OUT_DIR = path.join(DEMO_DIR, 'out')

// Every seeded account uses this domain, so a reset can never touch a real user.
export const EMAIL_DOMAIN = 'demo.vintai.invalid'

export function fail(message) {
  console.error(`\n✖ ${message}\n`)
  process.exit(1)
}

function parseEnvFile(file) {
  const values = {}
  if (!fs.existsSync(file)) return values
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq === -1) continue
    let value = trimmed.slice(eq + 1).trim()
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1)
    values[trimmed.slice(0, eq).trim()] = value
  }
  return values
}

let cached = null

export function loadEnv() {
  if (cached) return cached
  const file = path.join(DEMO_DIR, '.env.demo')
  const fromEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('DEMO_')))
  const v = { ...parseEnvFile(file), ...fromEnv }

  const missing = ['DEMO_SUPABASE_URL', 'DEMO_SUPABASE_SERVICE_ROLE_KEY', 'DEMO_CONFIRM_PROJECT_REF'].filter((k) => !v[k])
  if (missing.length) fail(`Missing ${missing.join(', ')} in demo/.env.demo (copy demo/.env.demo.example).`)

  const ref = new URL(v.DEMO_SUPABASE_URL).hostname.split('.')[0]
  if (v.DEMO_CONFIRM_PROJECT_REF !== ref) {
    fail(`Safety check: DEMO_CONFIRM_PROJECT_REF is "${v.DEMO_CONFIRM_PROJECT_REF}" but the URL points at "${ref}".`)
  }
  if (v.DEMO_FORBIDDEN_PROJECT_REF && v.DEMO_FORBIDDEN_PROJECT_REF === ref) {
    fail(`Safety check: "${ref}" is listed as DEMO_FORBIDDEN_PROJECT_REF (production).`)
  }

  cached = {
    supabaseUrl: v.DEMO_SUPABASE_URL.replace(/\/$/, ''),
    serviceRoleKey: v.DEMO_SUPABASE_SERVICE_ROLE_KEY,
    projectRef: ref,
    appUrl: (v.DEMO_APP_URL || 'http://localhost:3000').replace(/\/$/, ''),
    password: v.DEMO_PASSWORD || 'Demo-Only-Password-1!',
  }
  return cached
}

export function serviceClient() {
  const env = loadEnv()
  return createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
}

export function hasFlag(name) {
  return process.argv.includes(`--${name}`)
}

export function flagValue(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i !== -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : fallback
}
