'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { createLiveInput, deleteLiveInput } from '@/lib/cloudflare/stream'
import { hasPublishedListing } from '@/features/listings/queries/has-published-listing'
import { goLiveNowSchema } from '../validation/go-live-now'
import type { LiveIngestResult } from '../types'

// "Go Live Now": creates a session that skips Scheduled. Same Cloudflare
// helpers and result shape as startLiveSession(), with the same
// create-input-first, clean-up-on-failure ordering (Cloudflare and
// Postgres can't share a transaction).
export async function goLiveNow(
  _previousState: LiveIngestResult | null,
  formData: FormData
): Promise<LiveIngestResult> {
  const parsed = goLiveNowSchema.safeParse({ title: formData.get('title') })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid title.',
    }
  }

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to go live.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can go live.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before going live.',
    }
  }

  // Go-live gate: nothing published means nothing to show. Checked
  // before any Cloudflare call.
  const hasListing = await hasPublishedListing(supabase, user.id)

  if (!hasListing) {
    return {
      success: false,
      error: 'You need at least one published listing before you can go live.',
    }
  }

  let liveInput
  try {
    liveInput = await createLiveInput(`live-session-${user.id}-${Date.now()}`)
  } catch {
    return {
      success: false,
      error: 'The live broadcast could not be created. Please try again.',
    }
  }

  const nowIso = new Date().toISOString()

  // Service role: clients can only insert Scheduled sessions and never
  // set cloudflare_stream_id. Verification and the go-live gate were
  // checked above; supplier_id is the authenticated user.
  const serviceClient = createServiceRoleClient()

  const { error: insertError } = await serviceClient.from('live_sessions').insert({
    supplier_id: user.id,
    title: parsed.data.title,
    status: 'Live',
    // NOT NULL column; "now" is the only meaningful value here.
    scheduled_start_at: nowIso,
    started_at: nowIso,
    cloudflare_stream_id: liveInput.uid,
  })

  if (insertError) {
    // Best-effort cleanup of the orphaned live input.
    try {
      await deleteLiveInput(liveInput.uid)
    } catch {
      console.error(
        `Failed to clean up orphaned Cloudflare live input ${liveInput.uid} after a failed go-live-now insert for supplier ${user.id}.`
      )
    }

    return { success: false, error: 'The live session could not be created.' }
  }

  revalidatePath('/supplier/live-sessions')

  return { success: true, ingest: liveInput.ingest }
}