'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { uploadAvatarSchema } from '../validation/avatar'
import type { ProfileUpdateResult } from '../types'
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

const STORAGE_BUCKET = 'avatars'

// One object per user (<user_id>/avatar), replaced in place with
// upsert: true so old files never accumulate.
export async function uploadAvatar(
  _previousState: ProfileUpdateResult | null,
  formData: FormData
): Promise<ProfileUpdateResult> {
  const parsed = uploadAvatarSchema.safeParse({
    file: formData.get('file'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid image.',
    }
  }

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to upload an avatar.' }
  }

  const { file } = parsed.data

  // The avatars bucket's RLS checks this path against auth.uid().
  const storagePath = `${user.id}/avatar`

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, file, { contentType: file.type, upsert: true })

  if (uploadError) {
    return { success: false, error: 'The image could not be uploaded.' }
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath)

  // Cache-buster: the path never changes, so a replaced avatar would
  // otherwise stay cached.
  const avatarUrl = `${publicUrl}?v=${Date.now()}`

  const { error: updateError } = await supabase
    .from('users')
    .update({ avatar_url: avatarUrl })
    .eq('id', user.id)

  if (updateError) {
    return { success: false, error: 'The avatar could not be saved.' }
  }

  revalidatePath('/settings')
  // A supplier's name and photo appear on the cached public pages.
  refreshPublicData(PUBLIC_TAGS.suppliers)

  return { success: true }
}
