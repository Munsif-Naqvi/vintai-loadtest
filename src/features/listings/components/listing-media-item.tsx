'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { setCoverListingMedia } from '../actions/set-cover-listing-media'
import { deleteListingMedia } from '../actions/delete-listing-media'
import type { CreateListingResult, ListingMedia } from '../types'

interface ListingMediaItemProps {
  media: ListingMedia
  listingId: string
  publicUrl: string
}

// Restyled for Stage 5 (supplier listings UI migration) — presentation
// only, using the shared Card/Badge primitives instead of ad hoc
// borders. setCoverListingMedia, deleteListingMedia, and every disabled
// condition below are unchanged.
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
    <Card className="gap-2 p-3">
      <div className="bg-muted relative aspect-square w-full overflow-hidden rounded-md">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={publicUrl} alt="" className="h-full w-full object-cover" />
        {media.is_cover && (
          <Badge tone="success" className="absolute top-2 left-2">
            Cover
          </Badge>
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
        <p role="alert" className="text-destructive text-xs">
          {setCoverState.error}
        </p>
      )}

      {deleteState?.success === false && (
        <p role="alert" className="text-destructive text-xs">
          {deleteState.error}
        </p>
      )}
    </Card>
  )
}
