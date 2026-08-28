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

// Fully optional feature: a supplier who never touches this panel sees
// no change at all to the existing present/grade flow below it — the
// existing listing picker for actually presenting a listing is
// completely untouched, works exactly as it always has, regardless of
// whether anything is selected here. This panel is purely curation of
// what's announced to viewers as "upcoming," not a restriction on what
// can actually be presented.
//
// Design (2026-08-26, revised by Refinement 2 on 2026-08-28): the
// supplier's own view here shows their FULL current selection —
// including a listing that's already been presented — with the same
// Remove button as anything else. Presented ≠ permanently ineligible:
// removing it here deletes the underlying selection row (this
// component's existing handleDeselect, unchanged), which lets it be
// added again via "Add a listing" below, and it becomes visible to
// viewers as upcoming again once re-added (see
// getUpcomingListingsForLiveSession's own comment for how "already
// presented" is scoped to the current selection, not the listing's full
// history). None of this touches `presentations` — presentation history
// is preserved exactly as before, both across a remove/re-add and
// across being presented again afterwards.
//
// Refinement 3 (2026-08-28): the low-emphasis "Presented" badge below
// is purely a read of `listing.presented` (from
// getSelectedListingsForLiveSession / this component's own optimistic
// update on Add) — no new state, no interaction of its own. It only
// ever appears in this Upcoming Listings list, never in the separate
// active-presentation section elsewhere on the page, and disappears the
// same way the listing itself does: Remove deletes the selection row,
// so both the row and its badge are gone together.
export function UpcomingListingsManager({
  liveSessionId,
  availableToSelect,
  initialUpcoming,
}: UpcomingListingsManagerProps) {
  const [upcoming, setUpcoming] = useState(initialUpcoming)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  // Follow-up to Refinement 3 (2026-08-28): useState(initialUpcoming)
  // only seeds this component's local state on first mount — it never
  // re-reads the prop on its own. Presenting a listing (PresentListingButton,
  // a sibling elsewhere on this same page) calls revalidatePath on this
  // exact route, which re-runs the server fetch and gives this
  // component a fresh `initialUpcoming` (now with presented: true) — but
  // that fresh prop was previously silently dropped, and the badge only
  // showed up after a manual full page refresh (which remounts the
  // component, re-running the useState initializer). Rather than an
  // effect (which the project's lint rules correctly steer away from
  // for this exact "sync state to a changed prop" case, since it costs
  // an extra render), this resets during render itself — React's own
  // documented pattern for "adjusting state when a prop changes." It
  // doesn't fight the existing optimistic handleSelect/handleDeselect
  // updates below: those already produce a matching result, and the
  // very next revalidation just confirms it with a new array reference.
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
          // A listing just added here is, by definition, a fresh
          // selection row — see getAlreadyPresentedThisSelection for why
          // that always starts out not-yet-presented, even if this
          // exact listing was presented before an earlier removal.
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
        <p className="text-xs text-muted-foreground">
          Note: If a listing is already presented, it will be removed from the Upcoming section for viewers until you remove and re-add it here.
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