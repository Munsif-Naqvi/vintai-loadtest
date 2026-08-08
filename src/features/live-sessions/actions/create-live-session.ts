'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { createLiveSessionSchema } from '../validation/create-live-session'
import type { CreateLiveSessionResult } from '../types'

// Mirrors the listings feature's Server Action structure (see
// src/features/listings/actions/create-listing.ts): parse FormData,
// validate, resolve identity + verified-supplier status, perform the one
// Supabase operation this action owns, return a structured result.
// Route-level authorization (authenticated supplier) is already enforced
// by the Proxy for /supplier/*; the checks below are defense-in-depth for
// the action itself, and are also what specifically enforces
// "verified", which authorizeRoute() does not currently branch on for
// this particular route (the route requires the Supplier role generally,
// not verification status).
export async function createLiveSession(
  _previousState: CreateLiveSessionResult | null,
  formData: FormData
): Promise<CreateLiveSessionResult> {
  const parsed = createLiveSessionSchema.safeParse({
    title: formData.get('title'),
    scheduled_start_at: formData.get('scheduled_start_at'),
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

  // supplier_id comes from the authenticated identity, and status is
  // fixed to Scheduled here — neither is ever read from client input.
  // started_at, ended_at, and cloudflare_stream_id are omitted entirely
  // so the column defaults (NULL) apply.
  const { error } = await supabase.from('live_sessions').insert({
    supplier_id: user.id,
    title: parsed.data.title,
    scheduled_start_at: parsed.data.scheduled_start_at.toISOString(),
    status: 'Scheduled',
  })

  if (error) {
    return { success: false, error: 'This live session could not be created.' }
  }

  redirect('/supplier/live-sessions')
}