'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import {
  selectListingForLiveSession,
  deselectListingForLiveSession,
} from '../actions/select-listing-for-live-session'
import type { UpcomingListing } from '../queries/get-upcoming-listings-for-live-session'

interface SelectableListing {
  id: string
  title: string
}

interface UpcomingListingsManagerProps {
  liveSessionId: string
  availableToSelect: SelectableListing[]
  initialUpcoming: UpcomingListing[]
}

// Fully optional feature: a supplier who never touches this panel sees
// no change at all to the existing present/grade flow below it — the
// existing listing picker for actually presenting a listing is
// completely untouched, works exactly as it always has, regardless of
// whether anything is selected here. This panel is purely curation of
// what's announced to viewers as "upcoming," not a restriction on what
// can actually be presented.
//
// Simplified design (2026-08-26): once a listing has been presented at
// least once, it drops out of this list entirely — no "Shown earlier"
// tag, no keeping it visible. A real, accepted consequence of this: the
// underlying selection row (live_session_selected_listings) is NOT
// automatically removed when that happens — it just becomes a
// permanently-hidden, harmless artifact for this session, since nothing
// reads it once it's excluded here. There is no UI path to "clean it
// up" after the fact, which is a deliberate simplification, not an
// oversight — it has no effect on anything else (grading, orders,
// what's actually presentable).
export function UpcomingListingsManager({
  liveSessionId,
  availableToSelect,
  initialUpcoming,
}: UpcomingListingsManagerProps) {
  const [upcoming, setUpcoming] = useState(initialUpcoming)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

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
        { id: listing.id, title: listing.title, brand: '', category: '', price: 0, declared_grade: 'A' },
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
          Select which listings viewers should see as upcoming. You can still present any
          presentable listing at any time, selected or not.
        </p>
      </div>

      {upcoming.length > 0 && (
        <ul className="flex flex-col gap-1">
          {upcoming.map((listing) => (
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
          You don't have any listings to select from yet.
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