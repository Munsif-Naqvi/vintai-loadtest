'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { restoreListing } from '../actions/restore-listing'
import type { CreateListingResult } from '../types'

interface RestoreListingButtonProps {
  listingId: string
}

// Mirrors ArchiveListingButton's bind pattern: restoreListing needs the
// target listingId ahead of the (previousState, formData) shape
// useActionState requires, so it's partially applied via .bind().
export function RestoreListingButton({ listingId }: RestoreListingButtonProps) {
  const restoreThisListing = restoreListing.bind(null, listingId)

  const [state, formAction, isPending] = useActionState<
    CreateListingResult | null,
    FormData
  >(restoreThisListing, null)

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <Button type="submit" variant="outline" size="sm" disabled={isPending}>
          {isPending ? 'Restoring…' : 'Restore'}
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