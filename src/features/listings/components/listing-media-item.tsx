'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { setCoverListingMedia } from '../actions/set-cover-listing-media'
import { deleteListingMedia } from '../actions/delete-listing-media'
import type { CreateListingResult, ListingMedia } from '../types'

interface ListingMediaItemProps {
  media: ListingMedia
  listingId: string
  publicUrl: string
}

export function ListingMediaItem({ media, listingId, publicUrl }: ListingMediaItemProps) {
  const setCoverForThisMedia = setCoverListingMedia.bind(null, listingId, media.id)
  const deleteThisMedia = deleteListingMedia.bind(null, listingId, media.id)

  const [setCoverState, setCoverAction, isSettingCover] = useActionState<
    CreateListingResult | null,
    FormData
  >(setCoverForThisMedia, null)

  const [deleteState, deleteAction, isDeleting] = useActionState<
    CreateListingResult | null,
    FormData
  >(deleteThisMedia, null)

  return (
    <div className="flex flex-col gap-2 rounded-md border border-input p-3">
      <div className="relative aspect-square w-full overflow-hidden rounded-md bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={publicUrl}
          alt=""
          className="h-full w-full object-cover"
        />
        {media.is_cover && (
          <span className="absolute left-2 top-2 rounded bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
            Cover
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <form action={setCoverAction}>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            disabled={media.is_cover || isSettingCover}
          >
            {isSettingCover ? 'Setting…' : 'Set as cover'}
          </Button>
        </form>

        <form action={deleteAction}>
          <Button type="submit" variant="outline" size="sm" disabled={isDeleting}>
            {isDeleting ? 'Deleting…' : 'Delete'}
          </Button>
        </form>
      </div>

      {setCoverState?.success === false && (
        <p role="alert" className="text-xs text-destructive">
          {setCoverState.error}
        </p>
      )}

      {deleteState?.success === false && (
        <p role="alert" className="text-xs text-destructive">
          {deleteState.error}
        </p>
      )}
    </div>
  )
}