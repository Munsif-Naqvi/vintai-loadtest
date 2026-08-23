'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { createLiveInput, deleteLiveInput } from '@/lib/cloudflare/stream'
import { hasPublishedListing } from '@/features/listings/queries/has-published-listing'
import { goLiveNowSchema } from '../validation/go-live-now'
import type { LiveIngestResult } from '../types'

// The second entry path from the milestone: "Go Live Now" skips the
// Scheduled state entirely. Deliberately minimal — no dedicated page,
// just this action plus a small inline form (see GoLiveNowForm) — per
// "do not build a large new UX for it."
//
// Reuses the exact same Cloudflare helpers (createLiveInput/
// deleteLiveInput) and the same LiveIngestResult shape as
// startLiveSession() — not a second, different Cloudflare integration.
// Since this creates a brand-new row rather than transitioning an
// existing one, there is no existing-status race to guard against (a
// fresh INSERT is inherently free of the "was this already Live"
// concern startLiveSession() has to handle) — but the same
// create-then-cleanup-on-persistence-failure ordering still applies,
// since Cloudflare and Postgres still can't share a transaction here.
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

  // Go-live gate: a supplier with nothing published has nothing viewers
  // could ever be shown, so broadcasting at all is not meaningful yet.
  // Checked before any Cloudflare call — failing here costs nothing and
  // avoids creating a live input that would immediately need cleanup.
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

  const { error: insertError } = await supabase.from('live_sessions').insert({
    supplier_id: user.id,
    title: parsed.data.title,
    status: 'Live',
    // scheduled_start_at is NOT NULL on this table; "now" is the only
    // meaningful value for a session that was never actually scheduled.
    scheduled_start_at: nowIso,
    started_at: nowIso,
    cloudflare_stream_id: liveInput.uid,
  })

  if (insertError) {
    // Best-effort cleanup, same reasoning as startLiveSession.ts — a
    // freshly created live input with nowhere to persist its id must
    // not be silently left behind.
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