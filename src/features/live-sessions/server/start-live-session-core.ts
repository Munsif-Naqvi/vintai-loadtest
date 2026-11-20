import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { createLiveInput, deleteLiveInput } from '@/lib/cloudflare/stream'
import { hasPublishedListing } from '@/features/listings/queries/has-published-listing'
import type { LiveIngestResult, LiveSessionStartResult } from '../types'
import { liveSessionTag, PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// Shared scheduled-session start for the web Server Action
// (actions/start-live-session.ts) and the planned mobile route. The
// caller authenticates first and passes a client acting as that user
// (cookie or Bearer) plus the validated user.
//
// Cloudflare and Postgres can't share a transaction, so: create the
// Cloudflare live input first (if the session has none), then do one
// atomic update setting status, started_at and cloudflare_stream_id. If
// that update fails or matches no rows, delete the new live input
// (best-effort) so retries don't leave orphans.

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

  // Same go-live gate as goLiveNow; checked before any lookup or
  // Cloudflare call.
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
  // Saved with the session so the watch page never has to ask Cloudflare
  // for it (see get-public-live-playback-info.ts).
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

  // Service role: clients can't write status/started_at/
  // cloudflare_stream_id (a client-chosen stream id would expose another
  // supplier's ingest credentials). Verification and the go-live gate
  // were checked above; the WHERE conditions remain the ownership/state
  // boundary.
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
      // Best-effort orphan cleanup. The caller is told the start failed
      // either way.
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

  // Live and upcoming lists on the cached browsing pages changed.
  refreshPublicData(PUBLIC_TAGS.live, liveSessionTag(sessionId))
  return { success: true, sessionId, ingest }
}
