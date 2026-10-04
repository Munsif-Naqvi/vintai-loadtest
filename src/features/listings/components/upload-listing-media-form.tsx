'use client'

import { useActionState, useEffect, useId, useRef } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/utils/utils'
import { uploadListingMedia } from '../actions/upload-listing-media'
import type { CreateListingResult } from '../types'

interface UploadListingMediaFormProps {
  listingId: string
  currentCount: number
  // Refinement 6 (2026-08-28): optional — only the New Listing page's
  // inline image step (CreateListingForm) needs this. Edit/media pages
  // are Server Components that already re-fetch via revalidatePath on
  // their own listingId route, so they simply don't pass it and nothing
  // about their behavior changes.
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

// Refinement 6 (2026-08-28): reworked from a bare native file input +
// small text line into a first-class, self-explanatory section —
// uploadListingMedia, the 3-image cap, and every success/error branch
// are unchanged, only how the same form is presented. Two changes:
//   1. A capacity bar (three segments, filled left-to-right as images
//      are added) sits next to the "x / 3 images" count, in the same
//      spirit as this app's other progress-style indicators — immediate
//      visual feedback, not just a number.
//   2. The upload control is a large, clearly-labeled dropzone-styled
//      button (a styled <label> wrapping a visually-hidden file input —
//      standard accessible pattern, still a real native file picker),
//      not a bare small <input type="file">. Selecting a file
//      auto-submits the (unchanged) form immediately — one interaction,
//      not "pick a file, then also find a separate small Upload
//      button."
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
    // onUploaded is a fresh function reference on every parent render in
    // its one real caller (CreateListingForm) — depending on it here
    // would re-fire this effect on every unrelated re-render. `state` is
    // the only thing that actually signals a new successful upload.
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

        {/* The Server Action is still the actual enforcement point — this
            UI state only reflects it, e.g. if currentCount was stale. */}
        {state?.success === false && (
          <p role="alert" className="text-destructive text-sm">
            {state.error}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
