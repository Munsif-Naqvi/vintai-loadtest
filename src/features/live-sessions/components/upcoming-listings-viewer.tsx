import { Card } from "@/components/ui/card"
import { GradeBadge } from "@/features/listings/components/grade-badge"
import { formatPrice } from "@/lib/currency"
import type { UpcomingListing } from "../queries/get-upcoming-listings-for-live-session"

interface UpcomingListingsViewerProps {
  listings: UpcomingListing[]
}

// Read-only list for viewers. Deliberately unnumbered: upcoming listings
// are an announcement, not a purchase queue, so nothing should imply
// order or priority.
export function UpcomingListingsViewer({ listings }: UpcomingListingsViewerProps) {
  if (listings.length === 0) {
    return null
  }

  return (
    <Card className="gap-0 overflow-hidden rounded-2xl py-0">
      <div className="border-border flex items-center justify-between border-b px-4 py-3">
        <p className="text-[15px] font-semibold">Coming up in this session</p>
        <span className="text-muted-foreground bg-muted rounded-full px-2 py-0.5 text-[11px]">
          {listings.length} {listings.length === 1 ? "item" : "items"}
        </span>
      </div>
      <ul className="flex flex-col">
        {listings.map((listing) => (
          <li
            key={listing.id}
            className="border-border flex items-center justify-between gap-3 border-b px-4 py-3 text-sm last:border-b-0"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <p className="truncate font-semibold">{listing.title}</p>
              <p className="text-muted-foreground flex items-center gap-2 truncate text-xs">
                <GradeBadge grade={listing.declared_grade} />
                {listing.brand}
              </p>
            </div>
            <span className="font-heading shrink-0 text-base font-bold">{formatPrice(listing.price)}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
