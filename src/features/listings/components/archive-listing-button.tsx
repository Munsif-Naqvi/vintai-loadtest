'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { archiveListing } from '../actions/archive-listing'
import type { CreateListingResult } from '../types'

interface ArchiveListingButtonProps {
  listingId: string
}

// Mirrors PublishListingButton's bind pattern: archiveListing needs the
// target listingId ahead of the (previousState, formData) shape
// useActionState requires, so it's partially applied via .bind().
export function ArchiveListingButton({ listingId }: ArchiveListingButtonProps) {
  const archiveThisListing = archiveListing.bind(null, listingId)

  const [state, formAction, isPending] = useActionState<
    CreateListingResult | null,
    FormData
  >(archiveThisListing, null)

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <Button type="submit" variant="outline" size="sm" disabled={isPending}>
          {isPending ? 'Archiving…' : 'Archive'}
        </Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      )}
    </div>
  )
}