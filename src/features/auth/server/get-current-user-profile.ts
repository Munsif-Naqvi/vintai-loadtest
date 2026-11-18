import { createClient } from '@/lib/supabase/server'
import { getSessionUserId } from '@/lib/supabase/session-user'
import { getProfileById } from '../queries/get-profile-by-id'
import type { Profile } from '../types'

// A session doesn't guarantee a profile row; returns null if there isn't one.
export async function getCurrentUserProfile(): Promise<Profile | null> {
  const supabase = await createClient()

  // Runs behind almost every page: checked locally (see getSessionUserId).
  const userId = await getSessionUserId(supabase)

  if (!userId) {
    return null
  }

  return getProfileById(supabase, userId)
}