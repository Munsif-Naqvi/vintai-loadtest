'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { ProfileUpdateResult } from '../types'
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

const STORAGE_BUCKET = 'avatars'

// Storage first: if that fails avatar_url stays valid and removal can be retried.
export async function removeAvatar(
  _previousState: ProfileUpdateResult | null,
  _formData: FormData
): Promise<ProfileUpdateResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to remove your avatar.' }
  }

  const storagePath = `${user.id}/avatar`

  const { error: storageError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .remove([storagePath])

  if (storageError) {
    return { success: false, error: 'The avatar could not be removed.' }
  }

  const { error: updateError } = await supabase
    .from('users')
    .update({ avatar_url: null })
    .eq('id', user.id)

  if (updateError) {
    return { success: false, error: 'The avatar could not be removed.' }
  }

  revalidatePath('/settings')
  // A supplier's name and photo appear on the cached public pages.
  refreshPublicData(PUBLIC_TAGS.suppliers)

  return { success: true }
}
