import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { createLiveInput, deleteLiveInput } from '@/lib/cloudflare/stream'
import { hasPublishedListing } from '@/features/listings/queries/has-published-listing'
import type { LiveIngestResult, LiveSessionStartResult } from '../types'
import { liveSessionTag, PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// Scheduled-session start shared by the web action and the mobile route.
// Cloudflare and Postgres can't share a transaction: create the live input
// first, then one atomic update (status, started_at, cloudflare_stream_id);
// if that fails, delete the input (best-effort) so retries leave no orphans.

const GRACE_PERIOD_MS = 12 * 60 * 60 * 1000

interface LoadedSession {
  id: string
  status: string
  scheduled_start_at: string
  cloudflare_stream_id: string | null
}

export async function startLiveSessionCore(
  ctx: { supabase: SupabaseClient; user: { id: string } },
  sessionId: string
): Promise<LiveSessionStartResult> {
  const { supabase, user } = ctx

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can start live sessions.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before starting a live session.',
    }
  }

  // Same go-live gate as goLiveNow, before any Cloudflare call.
  const hasListing = await hasPublishedListing(supabase, user.id)

  if (!hasListing) {
    return {
      success: false,
      error: 'You need at least one published listing before you can go live.',
    }
  }

  // Explicit ownership check: live_sessions has a public-read policy for
  // Scheduled/Live sessions, so RLS alone won't scope this to the owner.
  const { data: session, error: sessionError } = await supabase
    .from('live_sessions')
    .select('id, status, scheduled_start_at, cloudflare_stream_id')
    .eq('id', sessionId)
    .eq('supplier_id', user.id)
    .single<LoadedSession>()

  if (sessionError || !session) {
    return {
      success: false,
      error: 'This live session does not exist, or does not belong to you.',
    }
  }

  if (session.status !== 'Scheduled') {
    return { success: false, error: `This live session is not Scheduled (current status: ${session.status}).` }
  }

  const now = new Date()
  const graceWindowStart = new Date(now.getTime() - GRACE_PERIOD_MS)

  if (new Date(session.scheduled_start_at) < graceWindowStart) {
    return {
      success: false,
      error: 'This live session is outside its 12-hour start window.',
    }
  }

  // Defensive only: a session gets cloudflare_stream_id in the same
  // update that makes it Live, so a Scheduled session shouldn't have one.
  let cloudflareStreamId = session.cloudflare_stream_id
  let ingest: Extract<LiveIngestResult, { success: true }>['ingest']
  let createdNewLiveInput = false
  // Saved so the watch page never asks Cloudflare.
  let webRtcPlaybackUrl: string | null = null

  if (!cloudflareStreamId) {
    try {
      const liveInput = await createLiveInput(`live-session-${sessionId}`)
      cloudflareStreamId = liveInput.uid
      ingest = liveInput.ingest
      webRtcPlaybackUrl = liveInput.ingest.webRtcPlaybackUrl || null
      createdNewLiveInput = true
    } catch {
      // Nothing persisted; the session stays Scheduled and can be retried.
      return {
        success: false,
        error: 'The live broadcast could not be created. Please try again.',
      }
    }
  } else {
    ingest = {
      rtmpsUrl: '',
      rtmpsStreamKey: '',
      rtmpUrl: '',
      rtmpStreamKey: '',
      webRtcPublishUrl: '',
    }
  }

  const nowIso = now.toISOString()
  const graceWindowStartIso = graceWindowStart.toISOString()

  // Service role: clients can't write these columns (a client-chosen stream
  // id would expose another supplier's ingest credentials). The WHERE
  // conditions stay the ownership/state boundary.
  const serviceClient = createServiceRoleClient()

  const { data: updated, error: updateError } = await serviceClient
    .from('live_sessions')
    .update({
      status: 'Live',
      started_at: nowIso,
      cloudflare_stream_id: cloudflareStreamId,
      ...(webRtcPlaybackUrl ? { webrtc_playback_url: webRtcPlaybackUrl } : {}),
    })
    .eq('id', sessionId)
    .eq('supplier_id', user.id)
    .eq('status', 'Scheduled')
    .gte('scheduled_start_at', graceWindowStartIso)
    .select('id')

  if (updateError || !updated || updated.length === 0) {
    if (createdNewLiveInput && cloudflareStreamId) {
      // Best-effort orphan cleanup; the start still reports failure.
      try {
        await deleteLiveInput(cloudflareStreamId)
      } catch {
        console.error(
          `Failed to clean up orphaned Cloudflare live input ${cloudflareStreamId} after a failed start for session ${sessionId}.`
        )
      }
    }

    return {
      success: false,
      error:
        'This live session could not be started. It may not exist, may not belong to you, may not currently be scheduled, or may be outside its 12-hour start window.',
    }
  }

  refreshPublicData(PUBLIC_TAGS.live, liveSessionTag(sessionId))
  return { success: true, sessionId, ingest }
}
