import type { SupabaseClient } from '@supabase/supabase-js'
import type { Profile } from '../types'

// Takes a client so it works from both server code and middleware.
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