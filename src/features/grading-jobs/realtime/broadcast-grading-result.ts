import { createClient } from '@/lib/supabase/server'
import { publishToLiveSessionChannel } from '@/features/live-sessions/realtime/publish-to-live-session-channel'
import type { GradingJobResult } from '../types'

// Uses Supabase Realtime's Broadcast feature, not Postgres Changes
// (postgres_changes). This is a deliberate architectural choice, not a
// stylistic one: grading_jobs has only grading_jobs_select_own (no
// public-read branch — confirmed by inspecting the existing RLS
// migrations before writing this). Realtime's postgres_changes replication
// respects table RLS for the subscribing client, so a reseller/viewer
// (who is not the owning supplier) could never receive postgres_changes
// events for grading_jobs without granting them table-level SELECT
// access — which would mean changing the locked RLS/security model, and
// likely exposing every grading job's full detail, not just completed
// results for the presentation they're currently watching.
//
// Broadcast sidesteps this entirely: it is a pub/sub channel, not a
// database-replication stream, so it requires no SELECT permission on
// grading_jobs at all. This is still "existing Supabase Realtime
// infrastructure" (Broadcast is a first-class part of the same Realtime
// product as postgres_changes and Presence) — not a custom WebSocket or
// a different realtime provider.
//
// The channel is scoped per live session, not per grading job, since
// that's what a viewer's page already knows before any grading job
// exists. The payload includes presentationId explicitly so a receiver
// can verify the result belongs to whatever presentation they're
// currently watching before displaying it — see the viewer-side
// subscription hook for that check.
export async function broadcastGradingResult(
  liveSessionId: string,
  presentationId: string,
  gradingJobId: string,
  result: GradingJobResult
): Promise<void> {
  const supabase = await createClient()
  await publishToLiveSessionChannel(supabase, liveSessionId, 'grading_result', {
    presentationId,
    gradingJobId,
    result,
  })
}