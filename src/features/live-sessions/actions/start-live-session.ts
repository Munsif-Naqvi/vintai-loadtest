'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { createLiveInput, deleteLiveInput } from '@/lib/cloudflare/stream'
import { hasPublishedListing } from '@/features/listings/queries/has-published-listing'
import type { LiveIngestResult } from '../types'

const GRACE_PERIOD_MS = 12 * 60 * 60 * 1000

interface LoadedSession {
  id: string
  status: string
  scheduled_start_at: string
  cloudflare_stream_id: string | null
}

// Bound with the target sessionId via .bind(null, sessionId) at the call
// site, same pattern as before. The Scheduled -> Live transition now
// also provisions a Cloudflare Stream Live Input — see Live Milestone A.
//
// Cloudflare and Postgres cannot share a transaction, so the ordering is
// deliberate: create the Cloudflare live input FIRST (if one doesn't
// already exist for this session), THEN perform ONE atomic DB update
// that sets status, started_at, AND cloudflare_stream_id together. If
// that update fails or matches zero rows after a live input was freshly
// created, the live input is deleted (best-effort) so a retry doesn't
// accumulate orphaned Cloudflare resources.
export async function startLiveSession(
  sessionId: string,
  _previousState: LiveIngestResult | null,
  _formData: FormData
): Promise<LiveIngestResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to start a live session.' }
  }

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

  // Same go-live gate as goLiveNow.ts — both are entry paths to the same
  // "start broadcasting" moment, so both need it. Checked before the
  // session lookup and any Cloudflare call, for the same fail-fast
  // reasoning.
  const hasListing = await hasPublishedListing(supabase, user.id)

  if (!hasListing) {
    return {
      success: false,
      error: 'You need at least one published listing before you can go live.',
    }
  }

  // Explicit ownership check via query condition, not inferred from RLS
  // visibility alone — live_sessions has a public-read policy for
  // Scheduled/Live sessions, so a plain "select by id" could otherwise
  // succeed for a session that isn't this supplier's own.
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

  // "If a session already has a Cloudflare Stream ID, do not blindly
  // create another input." In normal operation this branch should be
  // unreachable (a session only ever gets a cloudflare_stream_id in the
  // same atomic update that also flips it to Live, so a Scheduled
  // session should never already have one) — this exists as an explicit
  // defensive guard, not the primary idempotency mechanism. Note: since
  // ingest credentials are only ever returned once, at creation, a reused
  // ID here means the supplier does not get a fresh stream key back.
  let cloudflareStreamId = session.cloudflare_stream_id
  let ingest: Extract<LiveIngestResult, { success: true }>['ingest']
  let createdNewLiveInput = false

  if (!cloudflareStreamId) {
    try {
      const liveInput = await createLiveInput(`live-session-${sessionId}`)
      cloudflareStreamId = liveInput.uid
      ingest = liveInput.ingest
      createdNewLiveInput = true
    } catch {
      // Nothing was persisted; the session remains Scheduled and safe
      // to retry.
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

  // Ownership, current status, and the grace window are all still
  // enforced directly in this mutation's WHERE conditions — the earlier
  // reads above are for friendly error messages and the Cloudflare
  // decision, not the actual authorization boundary.
  const { data: updated, error: updateError } = await supabase
    .from('live_sessions')
    .update({ status: 'Live', started_at: nowIso, cloudflare_stream_id: cloudflareStreamId })
    .eq('id', sessionId)
    .eq('supplier_id', user.id)
    .eq('status', 'Scheduled')
    .gte('scheduled_start_at', graceWindowStartIso)
    .select('id')

  if (updateError || !updated || updated.length === 0) {
    if (createdNewLiveInput && cloudflareStreamId) {
      // Best-effort cleanup so a retry doesn't create a second orphaned
      // live input. If this itself fails, the failure is not hidden —
      // the caller still gets told the start failed, and the orphan is
      // a known, explained possibility rather than a silent one.
      try {
        await deleteLiveInput(cloudflareStreamId)
      } catch {
        // Deliberately not escalated further in this milestone (no
        // retry/queue infra) — logged for operator visibility.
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

  revalidatePath('/supplier/live-sessions')

  return { success: true, ingest }
}