'use client'

import { startTransition, useActionState, useEffect, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { startLiveGradingJob } from '../actions/start-live-grading-job'
import { captureGradingJobMedia } from '@/features/grading-jobs/actions/capture-grading-job-media'
import type {
  StartLiveGradingJobResult,
} from '../types'
import type {
  CaptureGradingMediaResult,
  GradingJobResult,
} from '@/features/grading-jobs/types'
import type { BrowserBroadcasterHandle } from './browser-broadcaster'

interface LiveGradingPanelProps {
  sessionId: string
  presentationId: string
  broadcasterRef: RefObject<BrowserBroadcasterHandle | null>
}

const TOTAL_IMAGES = 3

// Exact shot set specified for this milestone — deliberately different
// wording from the standalone GradingCaptureCamera's SHOT_LABELS (which
// predates this milestone and is untouched). Kept as a plain array of
// {label, instruction} rather than reusing the older component's shape,
// since the instruction text itself is part of this milestone's explicit
// spec, not a cosmetic label.
const SHOTS = [
  { label: 'Full Front', instruction: 'Show the entire front of the garment clearly.' },
  {
    label: 'Close-up',
    instruction: "Move closer and show the garment's surface and details clearly.",
  },
  { label: 'Full Back', instruction: 'Turn the garment around and show the entire back clearly.' },
] as const

// Inline counterpart to GradingCaptureCamera (Milestone D): opens the
// same 3-shot inspection workflow, but as a panel layered on top of the
// existing live broadcast page rather than a navigation to
// /supplier/grading/[gradingJobId]. The broadcaster (BrowserBroadcaster)
// stays mounted and streaming for this panel's entire lifetime — this
// component never navigates, and captures frames via the broadcaster's
// own imperative captureFrame() handle instead of opening a second
// camera session.
//
// Reuses the existing captureGradingJobMedia Server Action completely
// unmodified — same validation, upload, grading_job_media RPC, and (on
// the 3rd image) processGradingJob() invocation as the standalone route.
// No second AI-processing path exists anywhere in this component.
export function LiveGradingPanel({ sessionId, presentationId, broadcasterRef }: LiveGradingPanelProps) {
  const [isInspecting, setIsInspecting] = useState(false)
  const [gradingJobId, setGradingJobId] = useState<string | null>(null)
  const [capturedCount, setCapturedCount] = useState(0)
  const [gradingResult, setGradingResult] = useState<GradingJobResult | null>(null)
  const [captureError, setCaptureError] = useState<string | null>(null)

  const startGradingForThisSession = startLiveGradingJob.bind(null, sessionId)
  const [startState, startAction, isStarting] = useActionState<
    StartLiveGradingJobResult | null,
    FormData
  >(startGradingForThisSession, null)

  const captureForThisJob = gradingJobId
    ? captureGradingJobMedia.bind(null, gradingJobId)
    : null
  const [captureState, captureFormAction, isCapturing] = useActionState<
    CaptureGradingMediaResult | null,
    FormData
  >(
    // A no-op fallback is required because useActionState needs an
    // action on every render, even before gradingJobId exists (the
    // "Grade Item" button hasn't been pressed yet). This path is never
    // actually reachable: the capture UI (and therefore any way to
    // trigger this action) only renders once gradingJobId is set.
    captureForThisJob ?? (async (state: CaptureGradingMediaResult | null) => state),
    null
  )

  const isComplete = capturedCount >= TOTAL_IMAGES

  async function handleStartGrading() {
    const formData = new FormData()
    startTransition(() => {
      startAction(formData)
    })
  }

  // Reacts to a successful start — opens the inline capture UI without
  // any navigation. presentationId is taken from the prop (the
  // Presentation active at the moment "Grade Item" was pressed), not
  // re-read from startState, though the two are expected to match; the
  // prop is the one actually used for Realtime scoping display below,
  // since it's what this component was rendered against. Matches
  // GradingCaptureCamera's own useEffect-on-action-state pattern rather
  // than updating state during render.
  useEffect(() => {
    if (startState?.success) {
      setIsInspecting(true)
      setGradingJobId(startState.gradingJobId)
    }
  }, [startState])

  useEffect(() => {
    if (captureState?.success) {
      setCapturedCount(captureState.imageNumber)
      setCaptureError(null)
      if (captureState.grading) {
        setGradingResult(captureState.grading)
      }
    } else if (captureState?.success === false) {
      setCaptureError(captureState.error)
    }
  }, [captureState])

  async function handleCapture() {
    setCaptureError(null)

    const frame = await broadcasterRef.current?.captureFrame()

    if (!frame) {
      setCaptureError(
        'Camera is not active. Make sure your broadcast camera is on before capturing.'
      )
      return
    }

    const file = new File([frame], 'capture.jpg', { type: 'image/jpeg' })
    const formData = new FormData()
    formData.set('file', file)

    // Manual invocation (not a native <form>), same reasoning as
    // GradingCaptureCamera: the frame has to be captured from the
    // broadcaster's video element first, so this can't be a plain
    // <form action>. startTransition is required for isCapturing to
    // update correctly.
    startTransition(() => {
      captureFormAction(formData)
    })
  }

  function handleClose() {
    setIsInspecting(false)
    setGradingJobId(null)
    setCapturedCount(0)
    setGradingResult(null)
    setCaptureError(null)
  }

  if (!isInspecting) {
    return (
      <div className="flex flex-col items-start gap-1">
        <Button type="button" onClick={handleStartGrading} disabled={isStarting}>
          {isStarting ? 'Starting…' : 'Grade Item'}
        </Button>
        {startState?.success === false && (
          <p role="alert" className="text-xs text-destructive">
            {startState.error}
          </p>
        )}
      </div>
    )
  }

  const isSubmittingThirdImage = isCapturing && capturedCount === TOTAL_IMAGES - 1

  return (
    <div className="flex flex-col gap-3 rounded-md border border-input p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Grading — Presentation {presentationId.slice(0, 8)}</p>
        {!isComplete && (
          <Button type="button" variant="ghost" size="sm" onClick={handleClose}>
            Cancel
          </Button>
        )}
      </div>

      {!isComplete && (
        <>
          <p className="text-sm text-muted-foreground">
            Shot {capturedCount + 1} of {TOTAL_IMAGES} — {SHOTS[capturedCount].label}
          </p>
          <p className="text-xs text-muted-foreground">{SHOTS[capturedCount].instruction}</p>

          <Button type="button" onClick={handleCapture} disabled={isCapturing}>
            {isSubmittingThirdImage
              ? 'Analyzing item…'
              : isCapturing
                ? 'Saving…'
                : 'Capture'}
          </Button>

          {captureError && (
            <p role="alert" className="text-sm text-destructive">
              {captureError}
            </p>
          )}
        </>
      )}

      {isComplete && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-emerald-600">{TOTAL_IMAGES} images captured.</p>

          {/* Every value below is read from the persisted grading_jobs
              row (via captureGradingJobMedia's returned `grading`),
              never recomputed here — matching the standalone capture
              page's own convention exactly. */}
          {gradingResult ? (
            <div className="flex flex-col gap-1 rounded-md border border-input p-4 text-sm">
              <p className="font-medium">Status: {gradingResult.status}</p>

              {gradingResult.status === 'Completed' && (
                <>
                  <p>Grade: {gradingResult.observed_grade ?? '—'}</p>
                  <p>Verification: {gradingResult.verification_result}</p>
                  {gradingResult.verification_reason && (
                    <p className="text-muted-foreground">{gradingResult.verification_reason}</p>
                  )}
                  {gradingResult.assessment_status === 'uncertain' &&
                    gradingResult.uncertainty_reason && (
                      <p className="text-amber-600">
                        Uncertain: {gradingResult.uncertainty_reason}
                      </p>
                    )}
                  {gradingResult.assessment && (
                    <p className="text-muted-foreground">{gradingResult.assessment}</p>
                  )}
                  {gradingResult.defects_found && gradingResult.defects_found.length > 0 && (
                    <ul className="list-disc pl-5 text-muted-foreground">
                      {gradingResult.defects_found.map((defect, index) => (
                        <li key={index}>
                          {defect.type} — {defect.location}: {defect.description}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}

              {gradingResult.status === 'Failed' && (
                <p className="text-destructive">
                  {gradingResult.failure_reason ?? 'Grading could not be completed.'}
                </p>
              )}

              {(gradingResult.status === 'Pending' || gradingResult.status === 'Processing') && (
                <p className="text-muted-foreground">Grading is still in progress.</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Grading inputs saved, but the result could not be loaded.
            </p>
          )}

          <Button type="button" variant="outline" onClick={handleClose}>
            Done
          </Button>
        </div>
      )}
    </div>
  )
}