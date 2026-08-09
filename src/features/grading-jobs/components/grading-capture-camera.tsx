'use client'

import Link from 'next/link'
import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { captureGradingJobMedia } from '../actions/capture-grading-job-media'
import type { CaptureGradingMediaResult } from '../types'

interface GradingCaptureCameraProps {
  gradingJobId: string
  liveSessionId: string
  initialCapturedCount: number
}

const TOTAL_IMAGES = 3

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

  const captureForThisJob = captureGradingJobMedia.bind(null, gradingJobId)
  const [state, formAction, isPending] = useActionState<
    CaptureGradingMediaResult | null,
    FormData
  >(captureForThisJob, null)

  const isComplete = capturedCount >= TOTAL_IMAGES

  useEffect(() => {
    if (isComplete) {
      return
    }

    let cancelled = false

    navigator.mediaDevices
      .getUserMedia({ video: true })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
      })
      .catch(() => {
        setCameraError('Camera access is required to capture inspection images.')
      })

    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [isComplete])

  useEffect(() => {
    if (state?.success) {
      setCapturedCount(state.imageNumber)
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
          {TOTAL_IMAGES} images captured. Grading inputs saved.
        </p>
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
        Capture {capturedCount + 1} of {TOTAL_IMAGES}
      </p>

      <div className="aspect-video w-full overflow-hidden rounded-md bg-muted">
        {cameraError ? (
          <div className="flex h-full w-full items-center justify-center p-4 text-center text-sm text-muted-foreground">
            {cameraError}
          </div>
        ) : (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full object-cover"
          />
        )}
      </div>

      <Button type="button" onClick={handleCapture} disabled={isPending || !!cameraError}>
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