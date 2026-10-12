'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { archiveListing } from '../actions/archive-listing'
import type { CreateListingResult } from '../types'

interface ArchiveListingButtonProps {
  listingId: string
  // Compact by default (list rows); the edit page uses 'destructive'.
  variant?: 'outline' | 'destructive'
  size?: 'sm' | 'default'
  className?: string
}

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