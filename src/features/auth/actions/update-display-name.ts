'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { updateDisplayNameSchema } from '../validation/update-display-name'
import type { ProfileUpdateResult } from '../types'
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// users_update_own RLS is the real protection; .eq('id', user.id) is
// defense in depth. display_name is never used for authorization.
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
  // A supplier's name and photo appear on the cached public pages.
  refreshPublicData(PUBLIC_TAGS.suppliers)

  return { success: true }
}