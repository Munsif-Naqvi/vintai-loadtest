'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { GradingJobResult } from '@/features/grading-jobs/types'
import { getVerificationTone, type VerificationTone } from '@/features/grading-jobs/hooks/verification-tone'
import { gradingResultBroadcastPayloadSchema } from '../validation/grading-result-broadcast'
import { gradingStartedBroadcastPayloadSchema } from '@/features/grading-jobs/validation/grading-started-broadcast'

// This viewer overlays a live video feed, so it deliberately keeps its
// own on-video color palette (bright emerald/red/amber against a dark
// backdrop) rather than the semantic --success/--destructive/--warning
// tokens LiveGradingPanel uses on the normal application surface — same
// domain tone from getVerificationTone(), different CSS for a different
// visual context, per this refinement's own scope.
const TONE_TEXT_CLASSES: Record<VerificationTone, string> = {
  success: 'text-emerald-400',
  destructive: 'text-red-400',
  warning: 'text-amber-400',
}

const TONE_LABELS: Record<VerificationTone, string> = {
  success: "Matches supplier's declared grade",
  destructive: 'Differs from the declared grade',
  warning: 'Not enough confidence for a clear result',
}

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

        // A cancelled inspection has no result to show — clear the
        // "Verifying…" state and render nothing, same as before grading
        // started.
        if (payload.result.status === 'Cancelled') {
          setResult(null)
          return
        }

        setResult(payload.result as GradingJobResult)
      })
      .subscribe()
 
    return () => {
      supabase.removeChannel(channel)
    }
  }, [liveSessionId, activePresentationId])
 
 
  // Restyled (Stage 9 — Live Viewer UI migration) into the wireframe's
  // floating "AI Verification" panel treatment. Every condition below
  // (isGradingInProgress/!result/result.status/assessment_status) is
  // identical to before this migration — only the returned markup
  // changed. In particular: this still renders nothing at all once
  // grading hasn't started for the active presentation (no fabricated
  // "not started yet" idle panel) — that is the existing, preserved
  // visibility rule, not a wireframe reproduction gap to fix.
  if (isGradingInProgress && !result) {
    return (
      <div className="absolute top-3 left-3 z-20 w-[210px] rounded-xl border border-emerald-400/25 bg-black/80 p-3 text-white backdrop-blur-sm">
        <div className="mb-2.5 flex items-center gap-1.5">
          <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
          <span className="text-[11px] font-bold tracking-wide text-emerald-400 uppercase">
            AI Verification
          </span>
        </div>
        <div className="flex gap-1 pb-1">
          <span className="size-1 animate-bounce rounded-full bg-emerald-400 [animation-delay:-0.3s]" />
          <span className="size-1 animate-bounce rounded-full bg-emerald-400 [animation-delay:-0.15s]" />
          <span className="size-1 animate-bounce rounded-full bg-emerald-400" />
        </div>
        <p className="text-[11px] text-white/50">Verifying against the declared grade…</p>
      </div>
    )
  }

  if (!result) {
    return null
  }

  // Failed is a GradingJobStatus, not a VerificationResult — it stays
  // its own distinct, muted-text branch here (matching LiveGradingPanel's
  // equally separate, but destructive-styled, Failed branch) rather than
  // being folded into getVerificationTone(), which only ever covers
  // Match/Mismatch/Uncertain. Null-verification_result never actually
  // occurs once status is 'Completed' (processGradingJob() always sets
  // both together) — the fallback to 'Uncertain' below only preserves
  // the exact same styling this ternary's own final `: {...amber...}`
  // branch already produced for that unreachable case before this change.
  const domainTone =
    result.status === 'Failed' ? null : getVerificationTone(result.verification_result ?? 'Uncertain')

  const verificationTone =
    domainTone === null
      ? { text: 'text-white/45', label: "Verification couldn't complete this time" }
      : { text: TONE_TEXT_CLASSES[domainTone], label: TONE_LABELS[domainTone] }

  return (
    <div className="absolute top-3 left-3 z-20 w-[220px] rounded-xl border border-emerald-400/25 bg-black/80 p-3 text-white backdrop-blur-sm">
      <div className="mb-2.5 flex items-center gap-1.5">
        <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
        <span className="text-[11px] font-bold tracking-wide text-emerald-400 uppercase">
          AI Verification
        </span>
        <span className="ml-auto text-[10px] text-white/40">
          {result.status === 'Completed' ? 'Verified' : result.status === 'Failed' ? 'Unavailable' : result.status}
        </span>
      </div>

      {result.status === 'Completed' && (
        <>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-[10px] tracking-wide text-white/35 uppercase">Observed</span>
            <span className="text-xs font-semibold">
              {result.observed_grade ? `Grade ${result.observed_grade}` : '—'}
            </span>
          </div>
          {result.confidence !== null && (
            <div className="flex items-center justify-between py-0.5">
              <span className="text-[10px] tracking-wide text-white/35 uppercase">Confidence</span>
              <span className="text-xs font-semibold">{Math.round(result.confidence * 100)}%</span>
            </div>
          )}
          <div className={`mt-2 flex items-center gap-1.5 border-t border-white/10 pt-2 text-[11px] ${verificationTone.text}`}>
            {verificationTone.label}
          </div>
          {result.assessment_status === 'uncertain' && result.uncertainty_reason && (
            <p className="mt-1 text-[10.5px] text-amber-400/80">{result.uncertainty_reason}</p>
          )}
          {result.assessment && (
            <p className="mt-1.5 text-[10.5px] text-white/45">{result.assessment}</p>
          )}
          {result.defects_found && result.defects_found.length > 0 && (
            <ul className="mt-1.5 list-disc pl-4 text-[10.5px] text-white/45">
              {result.defects_found.map((defect, index) => (
                <li key={index}>
                  {defect.type}, {defect.location}: {defect.description}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {result.status === 'Failed' && (
        <>
          <div className={`flex items-center gap-1.5 text-[11px] ${verificationTone.text}`}>
            {verificationTone.label}
          </div>
          <p className="mt-1 text-[10px] text-white/35">
            {result.failure_reason ?? "This doesn't mean the item failed grading, just that VintAI couldn't confirm it."}
          </p>
        </>
      )}
    </div>
  )
}