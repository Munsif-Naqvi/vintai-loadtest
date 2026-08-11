'use client'

import Link from 'next/link'
import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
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
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-emerald-600">
          {TOTAL_IMAGES} images captured.
        </p>

        {/* Minimal result/state presentation, per the milestone — not
            the final grading overlay. Every value below is read from
            the persisted grading_jobs row (via the capture action's
            returned `grading`), never recomputed here. */}
        {gradingResult ? (
          <div className="flex w-full flex-col gap-1 rounded-md border border-input p-4 text-sm">
            <p className="font-medium">Status: {gradingResult.status}</p>

            {gradingResult.status === 'Completed' && (
              <>
                <p>Verification: {gradingResult.verification_result}</p>
                {gradingResult.verification_reason && (
                  <p className="text-muted-foreground">{gradingResult.verification_reason}</p>
                )}
                {gradingResult.assessment && (
                  <p className="text-muted-foreground">{gradingResult.assessment}</p>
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
          <p className="text-sm text-muted-foreground">Grading inputs saved.</p>
        )}

        <Link
          href={`/supplier/live-sessions/${liveSessionId}/present`}
          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:opacity-90"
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