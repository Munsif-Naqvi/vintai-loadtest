import { createClient } from '@/src/lib/supabase/server'
import type { Profile } from '@/src/features/auth/types'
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

  const { data, error } = await supabase
    .from('users')
    .select(
      'id, role, display_name, avatar_url, status, supplier_verification_status, created_at, updated_at'
    )
    .eq('id', user.id)
    .single()

  if (error) {
    return null
  }

  return data as Profile
}