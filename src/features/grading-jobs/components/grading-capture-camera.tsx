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

// The three finalized inspection shots (Milestone 5.4 / prior discussion
// note): image_number is assigned purely by capture sequence, with
// nothing previously labeling which shot a given number represents. This
// array is the fix — the capture UI now tells the supplier what each
// shot is meant to be, closing that gap. It does not enforce or verify
// the content of what's captured (no framing/angle detection); it's
// labeling only, matching "keep this milestone minimal."
const SHOT_LABELS = ['Full garment', 'Front close-up', 'Back of garment']

// Intentionally minimal, per the milestone: no angle guidance, no
// frame-quality checks, no retake flow. Camera opens automatically, but
// no image is ever captured without an explicit tap on Capture.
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

  const captureForThisJob = captureGradingJobMedia.bind(null, gradingJobId)
  const [state, formAction, isPending] = useActionState<
    CaptureGradingMediaResult | null,
    FormData
  >(captureForThisJob, null)

  const [cameraStarted, setCameraStarted] = useState(false)

  const isComplete = capturedCount >= TOTAL_IMAGES

  // Requesting the camera only in response to an explicit tap, rather
  // than automatically on mount, is the cross-browser-safe pattern —
  // some browsers (Safari in particular) restrict or silently ignore
  // getUserMedia() calls that aren't triggered by a direct user gesture.
  // This also makes failures diagnosable: the error message now
  // includes the actual DOMException name (e.g. NotAllowedError if a
  // previous permission denial is cached for this origin,
  // NotFoundError if no camera device is available) instead of one
  // generic message covering every possible cause.
  async function startCamera() {
    setCameraError(null)

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera access requires a secure (HTTPS) connection. Please access this page over HTTPS.'
      )
      return
    }

    try {
      // Only facingMode is requested — no width/height hint. Requesting
      // a specific resolution can push some phone cameras into a
      // cropped/zoomed sensor mode instead of capturing their full
      // field of view and scaling down, which was making framing an
      // item difficult. facingMode alone still gets the rear camera by
      // default without constraining what the camera actually sees.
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

  useEffect(() => {
    if (isComplete) {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      setCameraStarted(false)
    }
  }, [isComplete])

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [])

  useEffect(() => {
    if (state?.success) {
      setCapturedCount(state.imageNumber)
      if (state.grading) {
        setGradingResult(state.grading)
      }
    }
  }, [state])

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
    const formData = new FormData()
    formData.set('file', file)

    // formAction is normally invoked implicitly inside a transition when
    // used as a native <form action>. Called manually here (since the
    // file has to be captured from the canvas first), it must be wrapped
    // in startTransition explicitly, or isPending never updates and React
    // logs a warning.
    startTransition(() => {
      formAction(formData)
    })
  }

  if (isComplete) {
    return (
      <div className="flex w-full flex-col items-start gap-3">
        <p className="text-success text-sm font-medium">{TOTAL_IMAGES} images captured.</p>

        {/* Minimal result/state presentation, per the milestone — not
            the final grading overlay. Every value below is read from
            the persisted grading_jobs row (via the capture action's
            returned `grading`), never recomputed here. Tone treatment
            (Match/Mismatch/Uncertain colors, Failed as destructive)
            matches LiveGradingPanel's GradingResultSummary for the same
            outcome, so a supplier sees the same visual language whether
            they graded inline during a broadcast or via this standalone
            page. */}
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

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Shot {capturedCount + 1} of {TOTAL_IMAGES} — {SHOT_LABELS[capturedCount]}
      </p>

      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-md bg-muted">
        {/* Always mounted, regardless of cameraStarted/cameraError — if
            this were conditionally rendered only once the stream exists,
            videoRef.current would still be null at the moment
            startCamera() tries to assign .srcObject, since that happens
            before the state update that would mount this element. */}
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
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

// Tone/chip treatment mirrors LiveGradingPanel's own GradingResultSummary
// (features/live-sessions/components/live-grading-panel.tsx) exactly —
// same Match/Mismatch/Uncertain colors, same Failed-as-destructive
// handling — so the standalone capture page and the inline Live
// Workspace panel present an identical outcome the same way. Kept as a
// separate, local component rather than a shared import: the two pages
// already independently define their own shot labels/instructions (see
// that file's own comment), and this keeps this feature's presentation
// self-contained rather than reaching into live-sessions for a UI-only
// helper.
function GradingResultCard({ result }: { result: GradingJobResult }) {
  if (result.status === 'Pending' || result.status === 'Processing') {
    return (
      <Card className="w-full border-none p-3.5 text-sm">
        <p className="text-muted-foreground">Grading is still in progress.</p>
      </Card>
    )
  }

  if (result.status === 'Failed') {
    return (
      <Card className="bg-destructive-muted w-full border-none p-3.5">
        <p className="text-destructive text-sm">
          {result.failure_reason ?? "Grading couldn't complete — this doesn't mean the item failed grading."}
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
          'Viewers will see this mismatch alongside your declared grade — consider re-declaring or presenting a different item.'}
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
              {defect.type} — {defect.location}: {defect.description}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}