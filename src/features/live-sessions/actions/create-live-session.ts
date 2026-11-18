'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { createLiveSessionSchema } from '../validation/create-live-session'
import type { CreateLiveSessionResult } from '../types'
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// The proxy already requires a supplier for /supplier/*; these checks
// are defense in depth and are what enforce "verified" (the route
// doesn't check verification).
export async function createLiveSession(
  _previousState: CreateLiveSessionResult | null,
  formData: FormData
): Promise<CreateLiveSessionResult> {
  const parsed = createLiveSessionSchema.safeParse({
    title: formData.get('title'),
    scheduled_start_at: formData.get('scheduled_start_at'),
    scheduled_time_zone: formData.get('scheduled_time_zone'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid live session details.',
    }
  }

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to create a live session.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can create live sessions.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before creating a live session.',
    }
  }

  // supplier_id never comes from client input. status takes its
  // 'Scheduled' default (clients have no INSERT privilege on status); the
  // other columns use their NULL defaults.
  const { error } = await supabase.from('live_sessions').insert({
    supplier_id: user.id,
    title: parsed.data.title,
    scheduled_start_at: parsed.data.scheduled_start_at.toISOString(),
    scheduled_time_zone: parsed.data.scheduled_time_zone,
  })

  if (error) {
    return { success: false, error: 'This live session could not be created.' }
  }

  // Live and upcoming lists on the cached browsing pages changed.
  refreshPublicData(PUBLIC_TAGS.live)
  redirect('/supplier/live-sessions')
}