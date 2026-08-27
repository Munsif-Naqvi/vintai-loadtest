import { Card } from "@/components/ui/card"
import { PresentListingButton } from "./present-listing-button"
import type { Listing } from "@/features/listings/types"

interface SwitchPresentationPanelProps {
  sessionId: string
  listings: Listing[]
  activeListingId: string | null
  // Preserves the pre-migration page's two distinct empty-state messages
  // (no listings at all vs. some listings but none presentable) — the
  // caller already knows which applies (allListings.length === 0) and
  // this panel has no reason to re-derive it.
  emptyMessage?: string
}

// Feature-owned restyle of the ad-hoc listing picker that already lived
// inline in present/page.tsx — same `listings` (presentableListings,
// computed server-side exactly as before), same PresentListingButton
// per row (its own presentListing() call/gating untouched), same
// activeListingId comparison. This purely reorganizes the existing
// markup into the wireframe's "Switch presentation" panel shape.
export function SwitchPresentationPanel({
  sessionId,
  listings,
  activeListingId,
  emptyMessage = 'None of your listings are currently presentable. Publish or restock a listing to present it here.',
}: SwitchPresentationPanelProps) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="border-border flex items-center justify-between border-b px-4 py-2.5">
        <p className="text-sm font-bold">Switch presentation</p>
        <span className="text-muted-foreground bg-muted rounded-full px-2 py-0.5 text-[11px]">
          {listings.length} eligible
        </span>
      </div>

      {listings.length === 0 ? (
        <p className="text-muted-foreground p-4 text-sm">{emptyMessage}</p>
      ) : (
        <ul className="flex flex-col">
          {listings.map((listing) => {
            const isActive = activeListingId === listing.id
            return (
              <li
                key={listing.id}
                className={`border-border flex items-center justify-between gap-3 border-b px-4 py-2.5 last:border-b-0 ${
                  isActive ? "bg-muted" : ""
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{listing.title}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    {isActive
                      ? "Presenting now"
                      : `${listing.available_quantity} available · Grade ${listing.declared_grade} declared`}
                  </p>
                </div>
                <PresentListingButton
                  liveSessionId={sessionId}
                  listingId={listing.id}
                  isActive={isActive}
                />
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
