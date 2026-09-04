'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { uploadAvatarSchema } from '../validation/avatar'
import type { ProfileUpdateResult } from '../types'

const STORAGE_BUCKET = 'avatars'

// Reuses the existing Supabase Storage setup, not a new storage
// mechanism — same upload()/getPublicUrl() calls the listing-media
// feature already uses, just against the avatars bucket (see the
// accompanying migration for its RLS policies).
//
// One deterministic, extension-less object per user (<user_id>/avatar)
// rather than a new file per upload: an avatar is a single current
// value, not a gallery, so `upsert: true` here always replaces the same
// object in place instead of accumulating orphaned old files — nothing
// extra to separately clean up on a later change.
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

  // Ownership-by-folder-segment, matching the listing-media bucket's own
  // RLS convention — the avatars_objects_insert_own/update_own policies
  // check this exact path shape against auth.uid().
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

  // The object's path never changes between uploads, so without a
  // cache-buster a replaced avatar would keep resolving to whatever the
  // browser (or a CDN in front of Storage) already cached for that exact
  // URL. avatar_url stores the full resolved URL directly (unlike
  // listing_media, which stores a bare storage_path and resolves it at
  // read time) since it's a single denormalized column on public.users,
  // not a table of its own with its own read-side resolution step.
  const avatarUrl = `${publicUrl}?v=${Date.now()}`

  const { error: updateError } = await supabase
    .from('users')
    .update({ avatar_url: avatarUrl })
    .eq('id', user.id)

  if (updateError) {
    return { success: false, error: 'The avatar could not be saved.' }
  }

  revalidatePath('/settings')

  return { success: true }
}
