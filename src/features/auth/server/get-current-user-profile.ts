import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '../queries/get-profile-by-id'
import type { Profile } from '../types'

// A session doesn't guarantee a profile row; returns null if there isn't one.
export async function getCurrentUserProfile(): Promise<Profile | null> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return null
  }

  return getProfileById(supabase, user.id)
}