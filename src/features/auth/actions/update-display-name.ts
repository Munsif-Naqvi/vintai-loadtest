'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { updateDisplayNameSchema } from '../validation/update-display-name'
import type { ProfileUpdateResult } from '../types'

// Authorization: the existing users_update_own RLS policy
// (using (auth.uid() = id) with check (auth.uid() = id)) already fully
// protects this — a plain authenticated client cannot update any row but
// its own, regardless of what this function does. The explicit
// .eq('id', user.id) below is defense-in-depth, matching this project's
// established convention elsewhere, not the actual security boundary.
// display_name is never used for authorization anywhere in this project
// and this function doesn't change that — it's a profile field only.
export async function updateDisplayName(
  _previousState: ProfileUpdateResult | null,
  formData: FormData
): Promise<ProfileUpdateResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to update your display name.' }
  }

  const parsed = updateDisplayNameSchema.safeParse({
    displayName: formData.get('displayName'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid display name.',
    }
  }

  const { error } = await supabase
    .from('users')
    .update({ display_name: parsed.data.displayName })
    .eq('id', user.id)

  if (error) {
    return { success: false, error: 'Could not update your display name. Please try again.' }
  }

  revalidatePath('/settings')

  return { success: true }
}