import type { SupabaseClient } from '@supabase/supabase-js'
import type { Profile } from '../types'

// Accepts an already-created Supabase client (server, or middleware's
// request-scoped client) so this query has one implementation regardless
// of execution context. No Next.js request/response APIs, no cookie
// handling — just the query.
export async function getProfileById(
  supabase: SupabaseClient,
  userId: string
): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('users')
    .select(
      'id, role, display_name, avatar_url, status, supplier_verification_status, created_at, updated_at'
    )
    .eq('id', userId)
    .single()

  if (error) {
    return null
  }

  return data as Profile
}