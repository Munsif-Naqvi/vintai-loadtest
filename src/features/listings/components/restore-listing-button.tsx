'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { restoreListing } from '../actions/restore-listing'
import type { CreateListingResult } from '../types'

interface RestoreListingButtonProps {
  listingId: string
  // Compact by default (list rows); the edit page uses 'default'.
  variant?: 'outline' | 'default'
  size?: 'sm' | 'default'
  className?: string
}

export function RestoreListingButton({
  listingId,
  variant = 'outline',
  size = 'sm',
  className,
}: RestoreListingButtonProps) {
  const restoreThisListing = restoreListing.bind(null, listingId)

  const [state, formAction, isPending] = useActionState<
    CreateListingResult | null,
    FormData
  >(restoreThisListing, null)

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <Button type="submit" variant={variant} size={size} disabled={isPending} className={className}>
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