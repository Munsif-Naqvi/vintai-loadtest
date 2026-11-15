import { createClient } from '@supabase/supabase-js'
import { loadEnv } from './env.mjs'

export function serviceClient() {
  const env = loadEnv()
  return createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

// All rows of a query, 1000 at a time (PostgREST's default cap).
export async function selectAll(buildQuery) {
  const rows = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await buildQuery().range(from, from + 999)
    if (error) throw new Error(error.message)
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}

export function chunk(list, size) {
  const out = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

// PostgREST RPC as a signed-in user, without a supabase-js client per user.
export async function rpcAsUser(accessToken, fn, args) {
  const env = loadEnv({ needServiceRole: false })
  const res = await fetch(`${env.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: env.anonKey,
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(30_000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`rpc ${fn} HTTP ${res.status}: ${text.slice(0, 120)}`)
  return text ? JSON.parse(text) : null
}
