'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { archiveListing } from '../actions/archive-listing'
import type { CreateListingResult } from '../types'

interface ArchiveListingButtonProps {
  listingId: string
  // Presentational only, defaulting to the compact row treatment used
  // on the list page — the edit page reuses this same component/action
  // with a full-width destructive treatment instead of adding a second
  // archive implementation.
  variant?: 'outline' | 'destructive'
  size?: 'sm' | 'default'
  className?: string
}

// Mirrors PublishListingButton's bind pattern: archiveListing needs the
// target listingId ahead of the (previousState, formData) shape
// useActionState requires, so it's partially applied via .bind().
export function ArchiveListingButton({
  listingId,
  variant = 'outline',
  size = 'sm',
  className,
}: ArchiveListingButtonProps) {
  const archiveThisListing = archiveListing.bind(null, listingId)

  const [state, formAction, isPending] = useActionState<
    CreateListingResult | null,
    FormData
  >(archiveThisListing, null)

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <Button type="submit" variant={variant} size={size} disabled={isPending} className={className}>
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