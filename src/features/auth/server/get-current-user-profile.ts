import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '../queries/get-profile-by-id'
import type { Profile } from '../types'

// Canonical way to load the current authenticated user's business profile.
// Identity (Supabase Auth) and profile (public.users) are fetched as two
// distinct steps on purpose: a valid session does not imply a profile row
// exists, and this helper surfaces that as null rather than assuming it.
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