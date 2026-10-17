'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
  initialUpcoming: SelectedListing[]
}

// Optional curation of what viewers see as "upcoming"; it doesn't
// restrict what can be presented. The supplier sees their full
// selection, including already-presented listings (with a "Presented"
// badge). Removing one deletes its selection row so it can be re-added
// and shown as upcoming again; presentation history is never touched.
export function UpcomingListingsManager({
  liveSessionId,
  availableToSelect,
  initialUpcoming,
}: UpcomingListingsManagerProps) {
  const [upcoming, setUpcoming] = useState(initialUpcoming)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  // useState only reads initialUpcoming on mount. Presenting a listing
  // revalidates this route and passes a fresh prop, so reset state during
  // render (React's "adjust state when a prop changes" pattern) rather
  // than in an effect.
  const [prevInitialUpcoming, setPrevInitialUpcoming] = useState(initialUpcoming)
  if (initialUpcoming !== prevInitialUpcoming) {
    setPrevInitialUpcoming(initialUpcoming)
    setUpcoming(initialUpcoming)
  }

  const upcomingIds = new Set(upcoming.map((listing) => listing.id))
  const remainingToSelect = availableToSelect.filter((listing) => !upcomingIds.has(listing.id))

  function handleSelect(listing: SelectableListing) {
    setErrorMessage(null)
    startTransition(async () => {
      const result = await selectListingForLiveSession(liveSessionId, listing.id)
      if (!result.success) {
        setErrorMessage(result.error)
        return
      }
      setUpcoming((current) => [
        ...current,
        {
          id: listing.id,
          title: listing.title,
          brand: '',
          category: '',
          price: 0,
          declared_grade: 'A',
          // A new selection row always starts not-yet-presented (see
          // getAlreadyPresentedThisSelection).
          presented: false,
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
      setUpcoming((current) => current.filter((listing) => listing.id !== listingId))
    })
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-input p-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium">Upcoming Listings (optional)</h2>
        <p className="text-xs text-muted-foreground">
          Select which listings viewers should see as upcoming.
        </p>
      </div>

      {upcoming.length > 0 && (
        <ul className="flex flex-col gap-1">
          {upcoming.map((listing) => (
            <li
              key={listing.id}
              className="flex items-center justify-between gap-2 rounded-md border border-input px-3 py-2 text-sm"
            >
              <span className="flex items-center gap-2">
                {listing.title}
                {listing.presented && <Badge tone="neutral">Presented</Badge>}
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
          <p className="text-xs text-muted-foreground">Add a listing:</p>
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

      {upcoming.length === 0 && remainingToSelect.length === 0 && (
        <p className="text-xs text-muted-foreground">
          You don&apos;t have any listings to select from yet.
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