'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { GradingJobResult } from '@/features/grading-jobs/types'
import { gradingResultBroadcastPayloadSchema } from '../validation/grading-result-broadcast'
import { gradingStartedBroadcastPayloadSchema } from '@/features/grading-jobs/validation/grading-started-broadcast'

interface LiveGradingResultViewerProps {
  liveSessionId: string
  activePresentationId: string | null
}
 
// Subscribes to the same 'live-session:{liveSessionId}' Broadcast
// channel the server publishes to (see
// features/grading-jobs/realtime/broadcast-grading-result.ts) using the
// browser Supabase client — no postgres_changes, no polling, no second
// realtime provider.
//
// Security review (2026-08-16), two fixes applied here:
//  1. { config: { private: true } } — activates the Realtime
//     Authorization RLS policies added in the accompanying migration.
//     Without this flag, the channel remains open pub/sub regardless of
//     what policies exist on realtime.messages, and any client could
//     forge a 'grading_result' event on this exact channel name.
//  2. Runtime schema validation (gradingResultBroadcastPayloadSchema)
//     instead of a raw `as` type assertion — a cast provided no actual
//     protection against a malformed or malicious payload shape.
//
// Presentation correctness (the invariant this milestone calls out
// explicitly): every incoming broadcast is checked against
// activePresentationId before being shown. If a grading job that was
// created against an older Presentation finishes and broadcasts AFTER
// the supplier has already switched to presenting something else, this
// component is now watching a DIFFERENT activePresentationId — the
// stale broadcast's presentationId won't match, and it is silently
// discarded rather than displayed as if it belonged to whatever is
// currently being presented. NOTE: this check is correctness-only, not
// a security control — see the security review for why (a forged
// message could set presentationId to whatever the current one is,
// which is itself publicly readable). The actual security fix is #1
// above, not this check.
export function LiveGradingResultViewer({
  liveSessionId,
  activePresentationId,
}: LiveGradingResultViewerProps) {
  const [result, setResult] = useState<GradingJobResult | null>(null)
  const [isGradingInProgress, setIsGradingInProgress] = useState(false)
 
  // Clears any previously-shown result the moment the presentation being
  // watched changes — a result belongs to the Presentation it was
  // computed for, never carried over to whatever is presented next.
  useEffect(() => {
    setResult(null)
    setIsGradingInProgress(false)
  }, [activePresentationId])
 
  useEffect(() => {
    if (!activePresentationId) {
      return
    }
 
    const supabase = createClient()
    const channel = supabase.channel(`live-session:${liveSessionId}`, {
      config: { private: true },
    })
 
    channel
      .on('broadcast', { event: 'grading_started' }, (message) => {
        const parsed = gradingStartedBroadcastPayloadSchema.safeParse(message.payload)
        if (!parsed.success) {
          return
        }
        if (parsed.data.presentationId !== activePresentationId) {
          // Same correctness reasoning as grading_result below — belongs
          // to a Presentation that isn't the one currently being watched.
          return
        }
        setIsGradingInProgress(true)
      })
      .on('broadcast', { event: 'grading_result' }, (message) => {
        const parsed = gradingResultBroadcastPayloadSchema.safeParse(message.payload)
 
        if (!parsed.success) {
          // Malformed or unrecognized payload shape — discarded rather
          // than rendered. Not expected in normal operation; deliberately
          // silent rather than surfacing a visible error to the viewer
          // for what is, from their perspective, a no-op.
          return
        }
 
        const payload = parsed.data
 
        if (payload.presentationId !== activePresentationId) {
          // Belongs to a Presentation that is no longer the one being
          // watched — discarded, not displayed. See the correctness
          // note above.
          return
        }
 
        setIsGradingInProgress(false)
        setResult(payload.result as GradingJobResult)
      })
      .subscribe()
 
    return () => {
      supabase.removeChannel(channel)
    }
  }, [liveSessionId, activePresentationId])
 
 
  if (isGradingInProgress && !result) {
    return (
      <div className="flex flex-col gap-1 rounded-md border border-input p-4 text-sm">
        <p className="text-muted-foreground">Grading in progress…</p>
      </div>
    )
  }
 
  if (!result) {
    return null
  }
 
  return (
    <div className="flex flex-col gap-1 rounded-md border border-input p-4 text-sm">
      <p className="font-medium">Grading result — Status: {result.status}</p>
 
      {result.status === 'Completed' && (
        <>
          <p>Grade: {result.observed_grade ?? '—'}</p>
          <p>Verification: {result.verification_result}</p>
          {result.verification_reason && (
            <p className="text-muted-foreground">{result.verification_reason}</p>
          )}
          {result.assessment_status === 'uncertain' && result.uncertainty_reason && (
            <p className="text-amber-600">Uncertain: {result.uncertainty_reason}</p>
          )}
          {result.assessment && (
            <p className="text-muted-foreground">{result.assessment}</p>
          )}
          {result.defects_found && result.defects_found.length > 0 && (
            <ul className="list-disc pl-5 text-muted-foreground">
              {result.defects_found.map((defect, index) => (
                <li key={index}>
                  {defect.type} — {defect.location}: {defect.description}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
 
      {result.status === 'Failed' && (
        <p className="text-destructive">
          {result.failure_reason ?? 'Grading could not be completed.'}
        </p>
      )}
    </div>
  )
}