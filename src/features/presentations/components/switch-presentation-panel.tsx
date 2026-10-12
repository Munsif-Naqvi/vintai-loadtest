import { Card } from "@/components/ui/card"
import { PresentListingButton } from "./present-listing-button"
import type { Listing } from "@/features/listings/types"

interface SwitchPresentationPanelProps {
  sessionId: string
  listings: Listing[]
  activeListingId: string | null
  // The caller knows which empty state applies (no listings vs none presentable).
  emptyMessage?: string
}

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
