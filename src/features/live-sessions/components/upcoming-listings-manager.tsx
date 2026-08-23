'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import {
  selectListingForLiveSession,
  deselectListingForLiveSession,
} from '../actions/select-listing-for-live-session'
import type { SelectedListing } from '../queries/get-selected-listings-for-live-session'

interface SelectableListing {
  id: string
  title: string
}

interface UpcomingListingsManagerProps {
  liveSessionId: string
  availableToSelect: SelectableListing[]
  initialSelected: SelectedListing[]
}

// Fully optional feature (agreed design): a supplier who never touches
// this panel sees no change at all to the existing present/grade flow
// below it — the existing listing picker for actually presenting a
// listing is completely untouched, works exactly as it always has,
// regardless of whether anything is selected here. This panel is purely
// curation of what's announced to viewers as "upcoming," not a
// restriction on what can actually be presented.
export function UpcomingListingsManager({
  liveSessionId,
  availableToSelect,
  initialSelected,
}: UpcomingListingsManagerProps) {
  const [selected, setSelected] = useState(initialSelected)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const selectedIds = new Set(selected.map((listing) => listing.id))
  const remainingToSelect = availableToSelect.filter((listing) => !selectedIds.has(listing.id))

  function handleSelect(listing: SelectableListing) {
    setErrorMessage(null)
    startTransition(async () => {
      const result = await selectListingForLiveSession(liveSessionId, listing.id)
      if (!result.success) {
        setErrorMessage(result.error)
        return
      }
      setSelected((current) => [
        ...current,
        {
          id: listing.id,
          title: listing.title,
          brand: '',
          category: '',
          price: 0,
          declared_grade: 'A',
          already_shown: false,
        },
      ])
    })
  }

  function handleDeselect(listingId: string) {
    setErrorMessage(null)
    startTransition(async () => {
      const result = await deselectListingForLiveSession(liveSessionId, listingId)
      if (!result.success) {
        setErrorMessage(result.error)
        return
      }
      setSelected((current) => current.filter((listing) => listing.id !== listingId))
    })
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-input p-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium">Presented Listings (optional)</h2>
        <p className="text-xs text-muted-foreground">
          Select which of your published listings viewers should see as Presented Listings. You can still
          present any published listing at any time, selected or not.
        </p>
      </div>

      {selected.length > 0 && (
        <ul className="flex flex-col gap-1">
          {selected.map((listing) => (
            <li
              key={listing.id}
              className="flex items-center justify-between gap-2 rounded-md border border-input px-3 py-2 text-sm"
            >
              <span className="flex items-center gap-2">
                {listing.title}
                {listing.already_shown && (
                  <span className="text-xs text-muted-foreground">Shown earlier</span>
                )}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={() => handleDeselect(listing.id)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}

      {remainingToSelect.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">Add a published listing:</p>
          <ul className="flex flex-col gap-1">
            {remainingToSelect.map((listing) => (
              <li
                key={listing.id}
                className="flex items-center justify-between gap-2 rounded-md border border-input px-3 py-2 text-sm"
              >
                <span>{listing.title}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={() => handleSelect(listing)}
                >
                  Add
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {selected.length === 0 && remainingToSelect.length === 0 && (
        <p className="text-xs text-muted-foreground">
          You don't have any published listings to select from yet.
        </p>
      )}

      {errorMessage && (
        <p role="alert" className="text-xs text-destructive">
          {errorMessage}
        </p>
      )}
    </div>
  )
}