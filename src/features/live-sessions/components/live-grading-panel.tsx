'use client'

import { startTransition, useActionState, useState, useTransition, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { startLiveGradingJob } from '../actions/start-live-grading-job'
import { captureGradingJobMedia } from '@/features/grading-jobs/actions/capture-grading-job-media'
import { cancelGradingJob } from '@/features/grading-jobs/actions/cancel-grading-job'
import type {
  StartLiveGradingJobResult,
} from '../types'
import type {
  CaptureGradingMediaResult,
  GradingJobResult,
} from '@/features/grading-jobs/types'
import { getVerificationTone, type VerificationTone } from '@/features/grading-jobs/hooks/verification-tone'
import type { BrowserBroadcasterHandle } from './browser-broadcaster'

// The reseller overlay intentionally uses its own classes for the same
// tones (see getVerificationTone).
const TONE_CLASSES: Record<VerificationTone, { surface: string; text: string }> = {
  success: { surface: 'bg-success-muted text-success', text: 'text-success' },
  destructive: { surface: 'bg-destructive-muted text-destructive', text: 'text-destructive' },
  warning: { surface: 'bg-warning-muted text-warning', text: 'text-warning' },
}

interface LiveGradingPanelProps {
  sessionId: string
  presentationId: string
  broadcasterRef: RefObject<BrowserBroadcasterHandle | null>
}

const TOTAL_IMAGES = 3

// Intentionally different wording from GradingCaptureCamera's SHOT_LABELS.
const SHOTS = [
  { label: 'Full Front', instruction: 'Show the entire front of the garment clearly.' },
  {
    label: 'Close-up',
    instruction: "Move closer and show the garment's surface and details clearly.",
  },
  { label: 'Full Back', instruction: 'Turn the garment around and show the entire back clearly.' },
] as const

// Inline counterpart to GradingCaptureCamera, layered over the live
// broadcast page. Never navigates: frames come from the broadcaster's
// captureFrame() handle so the stream keeps running, and uploads go
// through the same captureGradingJobMedia action. The 3rd frame is held
// locally until "Start Analysis" is tapped, which triggers grading.
export function LiveGradingPanel({ sessionId, presentationId, broadcasterRef }: LiveGradingPanelProps) {
  const [isInspecting, setIsInspecting] = useState(false)
  const [gradingJobId, setGradingJobId] = useState<string | null>(null)
  const [capturedCount, setCapturedCount] = useState(0)
  const [gradingResult, setGradingResult] = useState<GradingJobResult | null>(null)
  const [captureError, setCaptureError] = useState<string | null>(null)
  // The 3rd shot, captured but not yet uploaded.
  const [pendingFinalImage, setPendingFinalImage] = useState<File | null>(null)
  const [isCancelling, startCancelTransition] = useTransition()
  // Shown after a cancellation closes the panel.
  const [closedNotice, setClosedNotice] = useState<string | null>(null)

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
    // useActionState needs an action on every render; this fallback is
    // unreachable because the capture UI only renders once gradingJobId is set.
    captureForThisJob ?? (async (state: CaptureGradingMediaResult | null) => state),
    null
  )

  const isComplete = capturedCount >= TOTAL_IMAGES
  const isReadyToSubmit = capturedCount === TOTAL_IMAGES - 1 && pendingFinalImage !== null

  async function handleStartGrading() {
    setClosedNotice(null)
    const formData = new FormData()
    startTransition(() => {
      startAction(formData)
    })
  }

  // Apply each new action result during render (not in an effect).
  const [prevStartState, setPrevStartState] = useState(startState)
  if (startState !== prevStartState) {
    setPrevStartState(startState)
    if (startState?.success) {
      setIsInspecting(true)
      setGradingJobId(startState.gradingJobId)
    }
  }

  const [prevCaptureState, setPrevCaptureState] = useState(captureState)
  if (captureState !== prevCaptureState) {
    setPrevCaptureState(captureState)
    if (captureState?.success) {
      setCapturedCount(captureState.imageNumber)
      setCaptureError(null)
      if (captureState.complete) {
        setPendingFinalImage(null)
      }
      if (captureState.grading) {
        setGradingResult(captureState.grading)
      }
    } else if (captureState?.success === false) {
      setCaptureError(captureState.error)
    }
  }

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

    // The 3rd shot waits for an explicit "Start Analysis" tap.
    if (capturedCount === TOTAL_IMAGES - 1) {
      setPendingFinalImage(file)
      return
    }

    submitImage(file)
  }

  function handleStartAnalysis() {
    if (!isReadyToSubmit || !pendingFinalImage || isCapturing) {
      return
    }
    setCaptureError(null)
    submitImage(pendingFinalImage)
  }

  function submitImage(file: File) {
    const formData = new FormData()
    formData.set('file', file)

    // Not a <form action>: the frame must be captured from the video
    // first. startTransition keeps isCapturing accurate.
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
    setPendingFinalImage(null)
  }

  // Waits for the server to confirm the cancellation before closing, so a
  // Pending job can't block later attempts and nothing is falsely shown as
  // cancelled. Disabled during a request: Server Actions run one at a
  // time, so a cancel would only land after analysis finished.
  function handleCancel() {
    if (!gradingJobId || isCapturing || isCancelling) {
      return
    }
    const jobId = gradingJobId
    setCaptureError(null)
    startCancelTransition(async () => {
      const result = await cancelGradingJob(jobId)
      if (result.success) {
        handleClose()
        setClosedNotice('Grading cancelled. You can start a new inspection.')
      } else if (result.alreadyFinished) {
        handleClose()
        setClosedNotice(result.error)
      } else {
        setCaptureError(result.error)
      }
    })
  }

  if (!isInspecting) {
    return (
      <div className="flex flex-col items-start gap-1.5">
        <p className="text-muted-foreground text-xs">
          Run AI grading to verify this item against its declared grade. VintAI captures 3
          photos from your live feed.
        </p>
        {closedNotice && <p className="text-muted-foreground text-xs">{closedNotice}</p>}
        <Button type="button" className="w-full" onClick={handleStartGrading} disabled={isStarting}>
          {isStarting ? 'Starting…' : 'Start AI grading'}
        </Button>
        {startState?.success === false && (
          <p role="alert" className="text-destructive text-xs">
            {startState.error}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3" data-presentation-id={presentationId}>
      {!isComplete && (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">
              {isReadyToSubmit
                ? `${TOTAL_IMAGES} of ${TOTAL_IMAGES} shots captured`
                : `Shot ${capturedCount + 1} of ${TOTAL_IMAGES} (${SHOTS[capturedCount].label})`}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleCancel}
              disabled={isCapturing || isCancelling}
            >
              {isCancelling ? 'Cancelling…' : 'Cancel'}
            </Button>
          </div>

          <div className="flex gap-1.5">
            {Array.from({ length: TOTAL_IMAGES }).map((_, index) => (
              <div
                key={index}
                className={`h-1 flex-1 rounded-full ${
                  index < capturedCount || isReadyToSubmit
                    ? 'bg-primary'
                    : index === capturedCount
                      ? 'bg-brand-amber'
                      : 'bg-muted'
                }`}
              />
            ))}
          </div>

          {isReadyToSubmit ? (
            <>
              <p className="text-success text-xs font-medium">
                All {TOTAL_IMAGES} shots captured. Ready for analysis.
              </p>
              <Button
                type="button"
                className="w-full"
                onClick={handleStartAnalysis}
                disabled={isCapturing || isCancelling}
              >
                {isCapturing ? 'Analyzing item…' : 'Start Analysis'}
              </Button>
            </>
          ) : (
            <>
              <p className="text-muted-foreground text-xs">{SHOTS[capturedCount].instruction}</p>

              <Button
                type="button"
                className="w-full"
                onClick={handleCapture}
                disabled={isCapturing || isCancelling}
              >
                {isCapturing ? 'Saving…' : 'Capture'}
              </Button>
            </>
          )}

          {captureError && (
            <p role="alert" className="text-destructive text-sm">
              {captureError}
            </p>
          )}
        </>
      )}

      {isComplete && (
        <div className="flex flex-col gap-3">
          {/* Values come from the persisted grading_jobs row, never recomputed. */}
          {gradingResult ? (
            <GradingResultSummary result={gradingResult} />
          ) : (
            <p className="text-muted-foreground text-sm">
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

function GradingResultSummary({ result }: { result: GradingJobResult }) {
  if (result.status === 'Pending' || result.status === 'Processing') {
    return <p className="text-muted-foreground text-sm">Grading is still in progress.</p>
  }

  if (result.status === 'Cancelled') {
    return <p className="text-muted-foreground text-sm">This grading job was cancelled.</p>
  }

  if (result.status === 'Failed') {
    return (
      <Card className="bg-destructive-muted border-none p-3.5">
        <p className="text-destructive text-sm">
          {result.failure_reason ?? "Grading couldn't complete. This doesn't mean the item failed grading."}
        </p>
      </Card>
    )
  }

  const isMatch = result.verification_result === 'Match'
  const isMismatch = result.verification_result === 'Mismatch'
  // Completed jobs always have a verification_result; the fallback only satisfies the type.
  const tone = getVerificationTone(result.verification_result ?? 'Uncertain')
  const toneClasses = TONE_CLASSES[tone]

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2.5">
        <div
          className={`flex size-9 shrink-0 items-center justify-center rounded-lg text-base font-black ${toneClasses.surface}`}
        >
          {result.observed_grade ?? '?'}
        </div>
        <div>
          <p className="text-sm font-extrabold">
            {result.observed_grade ? `Observed: Grade ${result.observed_grade}` : 'Uncertain result'}
          </p>
          <p className={`text-xs font-semibold ${toneClasses.text}`}>
            {isMatch && "✓ Matches your declared grade"}
            {isMismatch && '✕ Differs from your declared grade'}
            {!isMatch && !isMismatch && 'Confidence below threshold for a clear result'}
          </p>
        </div>
      </div>

      <Card className={`border-none p-3 text-xs ${toneClasses.surface}`}>
        {result.confidence !== null && <p>Confidence {Math.round(result.confidence * 100)}%.</p>}
        {isMatch && 'This result is now visible live to your viewers, tied to this presentation.'}
        {isMismatch &&
          'Viewers will see this mismatch alongside your declared grade. Consider re-declaring or presenting a different item.'}
        {!isMatch &&
          !isMismatch &&
          (result.uncertainty_reason ??
            'Not enough confidence for a clear result. Viewers see this as uncertain, not as a failed or passed grade.')}
      </Card>

      {result.assessment && <p className="text-muted-foreground text-xs">{result.assessment}</p>}

      {result.defects_found && result.defects_found.length > 0 && (
        <ul className="text-muted-foreground list-disc pl-4 text-xs">
          {result.defects_found.map((defect, index) => (
            <li key={index}>
              {defect.type}, {defect.location}: {defect.description}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}