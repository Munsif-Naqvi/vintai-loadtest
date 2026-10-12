'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { presentListing } from '../actions/present-listing'
import type { CreateLiveSessionResult } from '@/features/live-sessions/types'

interface PresentListingButtonProps {
  liveSessionId: string
  listingId: string
  isActive: boolean
}

export function PresentListingButton({
  liveSessionId,
  listingId,
  isActive,
}: PresentListingButtonProps) {
  const presentThisListing = presentListing.bind(null, liveSessionId, listingId)

  const [state, formAction, isPending] = useActionState<
    CreateLiveSessionResult | null,
    FormData
  >(presentThisListing, null)

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <Button
          type="submit"
          variant={isActive ? 'secondary' : 'outline'}
          size="sm"
          disabled={isActive || isPending}
        >
          {isPending ? 'Presenting…' : isActive ? 'Presenting now' : 'Present'}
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