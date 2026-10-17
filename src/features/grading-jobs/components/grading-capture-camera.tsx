'use client'

import Link from 'next/link'
import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { captureGradingJobMedia } from '../actions/capture-grading-job-media'
import type { CaptureGradingMediaResult, GradingJobResult } from '../types'

interface GradingCaptureCameraProps {
  gradingJobId: string
  liveSessionId: string
  initialCapturedCount: number
}

const TOTAL_IMAGES = 3

// Labels only; the captured content isn't verified.
const SHOT_LABELS = ['Full garment', 'Front close-up', 'Back of garment']

// Standalone capture page. No image is captured without a tap on
// Capture. Shots 1-2 upload on capture; shot 3 is held locally until
// "Start Analysis", whose upload triggers grading in
// captureGradingJobMedia.
export function GradingCaptureCamera({
  gradingJobId,
  liveSessionId,
  initialCapturedCount,
}: GradingCaptureCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [capturedCount, setCapturedCount] = useState(initialCapturedCount)
  const [gradingResult, setGradingResult] = useState<GradingJobResult | null>(null)
  // The 3rd shot, captured but not yet uploaded.
  const [pendingFinalImage, setPendingFinalImage] = useState<File | null>(null)

  const captureForThisJob = captureGradingJobMedia.bind(null, gradingJobId)
  const [state, formAction, isPending] = useActionState<
    CaptureGradingMediaResult | null,
    FormData
  >(captureForThisJob, null)

  const [cameraStarted, setCameraStarted] = useState(false)

  const isComplete = capturedCount >= TOTAL_IMAGES
  const isReadyToSubmit = capturedCount === TOTAL_IMAGES - 1 && pendingFinalImage !== null

  // Only on an explicit tap: Safari and others ignore getUserMedia()
  // without a user gesture. Errors include the DOMException name.
  async function startCamera() {
    setCameraError(null)

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera access requires a secure (HTTPS) connection. Please access this page over HTTPS.'
      )
      return
    }

    try {
      // No width/height hint: requesting a resolution can force some
      // phone cameras into a cropped/zoomed sensor mode.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
        },
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
      }
      setCameraStarted(true)
    } catch (error) {
      const name = error instanceof DOMException ? error.name : 'UnknownError'
      setCameraError(`Camera access failed (${name}). Check your browser's site permissions.`)
    }
  }

  // Stop the camera once all three shots exist. State is adjusted during
  // render; the effect only stops the stream.
  const allShotsTaken = isComplete || isReadyToSubmit
  const [prevAllShotsTaken, setPrevAllShotsTaken] = useState(allShotsTaken)
  if (allShotsTaken !== prevAllShotsTaken) {
    setPrevAllShotsTaken(allShotsTaken)
    if (allShotsTaken) {
      setCameraStarted(false)
    }
  }

  useEffect(() => {
    if (allShotsTaken) {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [allShotsTaken])

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [])

  // Apply each new action result during render (not in an effect).
  const [prevState, setPrevState] = useState(state)
  if (state !== prevState) {
    setPrevState(state)
    if (state?.success) {
      setCapturedCount(state.imageNumber)
      if (state.complete) {
        setPendingFinalImage(null)
      }
      if (state.grading) {
        setGradingResult(state.grading)
      }
    }
  }

  async function handleCapture() {
    const video = videoRef.current
    if (!video) {
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) {
      return
    }
    context.drawImage(video, 0, 0)

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.9)
    )
    if (!blob) {
      return
    }

    const file = new File([blob], 'capture.jpg', { type: 'image/jpeg' })

    // The 3rd shot waits for an explicit "Start Analysis" tap.
    if (capturedCount === TOTAL_IMAGES - 1) {
      setPendingFinalImage(file)
      return
    }

    submitImage(file)
  }

  function handleStartAnalysis() {
    if (!isReadyToSubmit || !pendingFinalImage || isPending) {
      return
    }
    submitImage(pendingFinalImage)
  }

  function submitImage(file: File) {
    const formData = new FormData()
    formData.set('file', file)

    // Called manually (the file comes from the canvas first), so it needs
    // startTransition or isPending never updates.
    startTransition(() => {
      formAction(formData)
    })
  }

  if (isComplete) {
    return (
      <div className="flex w-full flex-col items-start gap-3">
        <p className="text-success text-sm font-medium">{TOTAL_IMAGES} images captured.</p>

        {/* Values come from the persisted grading_jobs row, never recomputed. */}
        {gradingResult ? (
          <GradingResultCard result={gradingResult} />
        ) : (
          <p className="text-muted-foreground text-sm">Grading inputs saved.</p>
        )}

        <Link
          href={`/supplier/live-sessions/${liveSessionId}/present`}
          className={buttonVariants({ className: 'w-full' })}
        >
          Back to Presenting
        </Link>
      </div>
    )
  }

  if (isReadyToSubmit) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-success text-sm font-medium">
          {TOTAL_IMAGES} of {TOTAL_IMAGES} images captured. Ready for analysis.
        </p>

        <ul className="flex flex-col gap-1.5 text-sm">
          {SHOT_LABELS.map((label, index) => (
            <li key={label} className="flex items-center gap-2">
              <span aria-hidden="true" className="text-success font-bold">
                ✓
              </span>
              <span>
                Shot {index + 1}: {label}
              </span>
            </li>
          ))}
        </ul>

        <Button type="button" onClick={handleStartAnalysis} disabled={isPending}>
          {isPending ? 'Analyzing…' : 'Start Analysis'}
        </Button>

        {state?.success === false && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Shot {capturedCount + 1} of {TOTAL_IMAGES} ({SHOT_LABELS[capturedCount]})
      </p>

      {/* Width capped by viewport height so the header, title, preview and
          Capture all fit on one phone screen without scrolling. Still 3:4
          and object-contain, so what's shown is what's captured. svh so it
          doesn't jump as mobile toolbars show/hide. The subtracted height
          is the fixed chrome around the preview. */}
      <div className="relative mx-auto aspect-[3/4] w-full max-w-[calc((100svh-16rem-env(safe-area-inset-bottom,0px))*3/4)] overflow-hidden rounded-md bg-muted content:max-w-[calc((100svh-16.75rem-env(safe-area-inset-bottom,0px))*3/4)]">
        {/* Always mounted: startCamera() sets srcObject before any state
            update could mount it. */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="h-full w-full object-contain"
        />

        {(!cameraStarted || cameraError) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-muted p-4 text-center">
            {cameraError ? (
              <>
                <p className="text-sm text-muted-foreground">{cameraError}</p>
                <Button type="button" variant="outline" size="sm" onClick={startCamera}>
                  Try Again
                </Button>
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Tap below to enable your camera for this shot.
                </p>
                <Button type="button" onClick={startCamera}>
                  Enable Camera
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      <Button
        type="button"
        onClick={handleCapture}
        disabled={isPending || !cameraStarted}
      >
        {isPending ? 'Saving…' : 'Capture'}
      </Button>

      {state?.success === false && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </div>
  )
}

// Same visual treatment as LiveGradingPanel's GradingResultSummary, kept
// local so this feature doesn't import live-sessions UI.
function GradingResultCard({ result }: { result: GradingJobResult }) {
  if (result.status === 'Pending' || result.status === 'Processing') {
    return (
      <Card className="w-full border-none p-3.5 text-sm">
        <p className="text-muted-foreground">Grading is still in progress.</p>
      </Card>
    )
  }

  if (result.status === 'Cancelled') {
    return (
      <Card className="w-full border-none p-3.5 text-sm">
        <p className="text-muted-foreground">This grading job was cancelled.</p>
      </Card>
    )
  }

  if (result.status === 'Failed') {
    return (
      <Card className="bg-destructive-muted w-full border-none p-3.5">
        <p className="text-destructive text-sm">
          {result.failure_reason ?? "Grading couldn't complete. This doesn't mean the item failed grading."}
        </p>
      </Card>
    )
  }

  const isMatch = result.verification_result === 'Match'
  const isMismatch = result.verification_result === 'Mismatch'

  return (
    <div className="flex w-full flex-col gap-2.5">
      <div className="flex items-center gap-2.5">
        <div
          className={`flex size-9 shrink-0 items-center justify-center rounded-lg text-base font-black ${
            isMatch
              ? 'bg-success-muted text-success'
              : isMismatch
                ? 'bg-destructive-muted text-destructive'
                : 'bg-warning-muted text-warning'
          }`}
        >
          {result.observed_grade ?? '?'}
        </div>
        <div>
          <p className="text-sm font-extrabold">
            {result.observed_grade ? `Observed: Grade ${result.observed_grade}` : 'Uncertain result'}
          </p>
          <p
            className={`text-xs font-semibold ${
              isMatch ? 'text-success' : isMismatch ? 'text-destructive' : 'text-warning'
            }`}
          >
            {isMatch && '✓ Matches your declared grade'}
            {isMismatch && '✕ Differs from your declared grade'}
            {!isMatch && !isMismatch && 'Confidence below threshold for a clear result'}
          </p>
        </div>
      </div>

      <Card
        className={`border-none p-3 text-xs ${
          isMatch
            ? 'bg-success-muted text-success'
            : isMismatch
              ? 'bg-destructive-muted text-destructive'
              : 'bg-warning-muted text-warning'
        }`}
      >
        {result.confidence !== null && <p>Confidence {Math.round(result.confidence * 100)}%.</p>}
        {isMatch && 'This result is now visible live to your viewers, tied to this presentation.'}
        {isMismatch &&
          'Viewers will see this mismatch alongside your declared grade. Consider re-declaring or presenting a different item.'}
        {!isMatch &&
          !isMismatch &&
          (result.uncertainty_reason ??
            'Not enough confidence for a clear result. Viewers see this as uncertain, not as a failed or passed grade.')}
      </Card>

      {result.verification_reason && (
        <p className="text-muted-foreground text-xs">{result.verification_reason}</p>
      )}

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