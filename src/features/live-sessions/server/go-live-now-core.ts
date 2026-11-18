import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { createLiveInput, deleteLiveInput } from '@/lib/cloudflare/stream'
import { hasPublishedListing } from '@/features/listings/queries/has-published-listing'
import { goLiveNowSchema } from '../validation/go-live-now'
import type { LiveSessionStartResult } from '../types'
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// Shared "Go Live Now" logic for the web Server Action
// (actions/go-live-now.ts) and the planned mobile route. The caller
// authenticates first and passes a client acting as that user (cookie or
// Bearer) plus the validated user.
//
// Creates a session that skips Scheduled. Cloudflare and Postgres can't
// share a transaction, so: create the live input first, then insert the
// session; if the insert fails, delete the new input (best-effort) so
// retries don't leave orphans.

export type GoLiveTitleResult = { ok: true; title: string } | { ok: false; error: string }

// Exported so the web action can keep rejecting an invalid title before
// its sign-in check, exactly as it always has.
export function parseGoLiveTitle(rawTitle: unknown): GoLiveTitleResult {
  const parsed = goLiveNowSchema.safeParse({ title: rawTitle })

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid title.' }
  }

  return { ok: true, title: parsed.data.title }
}

export async function goLiveNowCore(
  ctx: { supabase: SupabaseClient; user: { id: string } },
  input: { title: unknown }
): Promise<LiveSessionStartResult> {
  const { supabase, user } = ctx

  const title = parseGoLiveTitle(input.title)

  if (!title.ok) {
    return { success: false, error: title.error }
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
  // checked above; supplier_id is the authenticated user. The insert and
  // its returned id are one statement, so an error means nothing was
  // written and the cleanup below can't orphan a session.
  const serviceClient = createServiceRoleClient()

  const { data: inserted, error: insertError } = await serviceClient
    .from('live_sessions')
    .insert({
      supplier_id: user.id,
      title: title.title,
      status: 'Live',
      // NOT NULL column; "now" is the only meaningful value here.
      scheduled_start_at: nowIso,
      started_at: nowIso,
      cloudflare_stream_id: liveInput.uid,
      // Saved so the watch page never has to ask Cloudflare for it.
      webrtc_playback_url: liveInput.ingest.webRtcPlaybackUrl || null,
    })
    .select('id')
    .single()

  if (insertError || !inserted) {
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

  // Live and upcoming lists on the cached browsing pages changed.
  refreshPublicData(PUBLIC_TAGS.live)
  return { success: true, sessionId: inserted.id as string, ingest: liveInput.ingest }
}
