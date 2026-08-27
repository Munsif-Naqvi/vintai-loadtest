'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { uploadListingMedia } from '../actions/upload-listing-media'
import type { CreateListingResult } from '../types'

interface UploadListingMediaFormProps {
  listingId: string
  currentCount: number
}

const MAX_IMAGES_PER_LISTING = 3

// Restyled for Stage 5 (supplier listings UI migration) — presentation
// only, wrapped in the shared Card primitive. uploadListingMedia, the
// 3-image cap, and every branch below are unchanged.
export function UploadListingMediaForm({
  listingId,
  currentCount,
}: UploadListingMediaFormProps) {
  const uploadForThisListing = uploadListingMedia.bind(null, listingId)

  const [state, formAction, isPending] = useActionState<
    CreateListingResult | null,
    FormData
  >(uploadForThisListing, null)

  const limitReached = currentCount >= MAX_IMAGES_PER_LISTING

  return (
    <Card className="py-4">
      <CardContent className="flex flex-col gap-2">
        <p className="text-muted-foreground text-sm">
          {currentCount} / {MAX_IMAGES_PER_LISTING} images
        </p>

        {limitReached ? (
          <p className="text-muted-foreground text-sm">
            This listing has reached the maximum of {MAX_IMAGES_PER_LISTING} images.
            Delete an image to upload a new one.
          </p>
        ) : (
          <form action={formAction} className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="file">Upload image</Label>
              <input
                id="file"
                name="file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                required
                className="text-sm"
              />
            </div>

            <Button type="submit" disabled={isPending}>
              {isPending ? 'Uploading…' : 'Upload'}
            </Button>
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
