'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { GradingJobResult } from '@/features/grading-jobs/types'
import { getVerificationTone, type VerificationTone } from '@/features/grading-jobs/hooks/verification-tone'
import { gradingResultBroadcastPayloadSchema } from '../validation/grading-result-broadcast'
import { gradingStartedBroadcastPayloadSchema } from '@/features/grading-jobs/validation/grading-started-broadcast'

// On-video palette (bright colors on a dark backdrop), intentionally
// different from LiveGradingPanel's semantic tokens.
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
 
// Listens on the private 'live-session:{id}' Broadcast channel (see
// grading-jobs/realtime/broadcast-grading-result.ts).
// - private: true activates the realtime.messages RLS policies; without
//   it anyone could forge a 'grading_result' event on this channel.
// - Payloads are validated with gradingResultBroadcastPayloadSchema.
// - Broadcasts for a presentation other than activePresentationId are
//   discarded. That is a correctness check only, not a security control.
export function LiveGradingResultViewer({
  liveSessionId,
  activePresentationId,
}: LiveGradingResultViewerProps) {
  const [result, setResult] = useState<GradingJobResult | null>(null)
  const [isGradingInProgress, setIsGradingInProgress] = useState(false)
 
  // A result belongs to its presentation; clear it when that changes.
  const [prevPresentationId, setPrevPresentationId] = useState(activePresentationId)
  if (activePresentationId !== prevPresentationId) {
    setPrevPresentationId(activePresentationId)
    setResult(null)
    setIsGradingInProgress(false)
  }
 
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
          // Not the presentation currently being watched.
          return
        }
        setIsGradingInProgress(true)
      })
      .on('broadcast', { event: 'grading_result' }, (message) => {
        const parsed = gradingResultBroadcastPayloadSchema.safeParse(message.payload)
 
        if (!parsed.success) {
          // Malformed payload: silently discarded.
          return
        }
 
        const payload = parsed.data
 
        if (payload.presentationId !== activePresentationId) {
          // Not the presentation currently being watched.
          return
        }
 
        setIsGradingInProgress(false)

        // Cancelled: nothing to show, back to the pre-grading state.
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
 
 
  // Renders nothing until grading starts for the active presentation.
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

  // Failed is a job status, not a verification result, so it gets its own
  // branch. The 'Uncertain' fallback only satisfies the type.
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