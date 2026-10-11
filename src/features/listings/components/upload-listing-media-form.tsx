'use client'

import { useActionState, useEffect, useId, useRef } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/utils/utils'
import { uploadListingMedia } from '../actions/upload-listing-media'
import type { CreateListingResult } from '../types'

interface UploadListingMediaFormProps {
  listingId: string
  currentCount: number
  // Only New Listing passes this; Edit refreshes via revalidatePath.
  onUploaded?: () => void
}

const MAX_IMAGES_PER_LISTING = 3

function UploadIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 13V3M10 3l-3.5 3.5M10 3l3.5 3.5" />
      <path d="M3 13v2a2 2 0 002 2h10a2 2 0 002-2v-2" />
    </svg>
  )
}

// Capacity bar plus a large dropzone-style label wrapping a hidden native
// file input. Choosing a file submits the form immediately.
export function UploadListingMediaForm({
  listingId,
  currentCount,
  onUploaded,
}: UploadListingMediaFormProps) {
  const uploadForThisListing = uploadListingMedia.bind(null, listingId)

  const [state, formAction, isPending] = useActionState<
    CreateListingResult | null,
    FormData
  >(uploadForThisListing, null)

  const formRef = useRef<HTMLFormElement>(null)
  const inputId = useId()

  useEffect(() => {
    if (state?.success === true) {
      onUploaded?.()
    }
    // `state` alone signals a new upload; onUploaded is a new function
    // reference on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  const limitReached = currentCount >= MAX_IMAGES_PER_LISTING

  return (
    <Card className="py-4">
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Images</span>
            <span className="text-muted-foreground text-xs">
              {currentCount} / {MAX_IMAGES_PER_LISTING}
            </span>
          </div>
          <div className="flex gap-1" role="img" aria-label={`${currentCount} of ${MAX_IMAGES_PER_LISTING} image slots used`}>
            {Array.from({ length: MAX_IMAGES_PER_LISTING }).map((_, index) => (
              <div
                key={index}
                className={cn(
                  'h-1.5 flex-1 rounded-full transition-colors',
                  index < currentCount ? 'bg-primary' : 'bg-muted'
                )}
              />
            ))}
          </div>
        </div>

        {limitReached ? (
          <p className="text-muted-foreground text-sm">
            This listing has reached the maximum of {MAX_IMAGES_PER_LISTING} images. Delete an
            image below to upload a new one.
          </p>
        ) : (
          <form ref={formRef} action={formAction}>
            <label
              htmlFor={inputId}
              className="border-input hover:bg-muted hover:border-ring focus-within:ring-ring/50 flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors focus-within:ring-3"
            >
              <UploadIcon />
              <span className="text-sm font-medium">
                {isPending ? 'Uploading…' : 'Add image'}
              </span>
              <span className="text-muted-foreground text-xs">
                Click to choose a JPEG, PNG, or WEBP file
                {currentCount === 0 && ' (the first image becomes the cover)'}
              </span>
              <input
                id={inputId}
                name="file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                required
                disabled={isPending}
                className="sr-only"
                onChange={(event) => {
                  if (event.target.files && event.target.files.length > 0) {
                    formRef.current?.requestSubmit()
                  }
                }}
              />
            </label>
          </form>
        )}

        {/* The Server Action enforces the cap; this only reflects it. */}
        {state?.success === false && (
          <p role="alert" className="text-destructive text-sm">
            {state.error}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
