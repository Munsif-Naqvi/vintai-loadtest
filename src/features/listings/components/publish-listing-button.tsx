'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { publishListing } from '../actions/publish-listing'
import type { CreateListingResult } from '../types'

interface PublishListingButtonProps {
  listingId: string
}

// Mirrors EditListingForm's bind pattern: publishListing needs the target
// listingId ahead of the (previousState, formData) shape useActionState
// requires, so it's partially applied via .bind().
export function PublishListingButton({ listingId }: PublishListingButtonProps) {
  const publishThisListing = publishListing.bind(null, listingId)

  const [state, formAction, isPending] = useActionState<
    CreateListingResult | null,
    FormData
  >(publishThisListing, null)

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <Button type="submit" variant="outline" size="sm" disabled={isPending}>
          {isPending ? 'Publishing…' : 'Publish'}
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