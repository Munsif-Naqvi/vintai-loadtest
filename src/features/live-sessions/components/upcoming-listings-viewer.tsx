import { Card } from "@/components/ui/card"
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
    <Card className="gap-0 overflow-hidden py-0">
      <div className="border-border flex items-center justify-between border-b px-4 py-2.5">
        <p className="text-sm font-bold">Coming up</p>
        <span className="text-muted-foreground bg-muted rounded-full px-2 py-0.5 text-[11px]">
          {listings.length} {listings.length === 1 ? "item" : "items"}
        </span>
      </div>
      <ul className="flex flex-col">
        {listings.map((listing) => (
          <li
            key={listing.id}
            className="border-border flex items-center justify-between gap-3 border-b px-4 py-2.5 text-sm last:border-b-0"
          >
            <div className="min-w-0">
              <p className="truncate font-semibold">{listing.title}</p>
              <p className="text-muted-foreground truncate text-xs">
                {listing.brand} · Grade {listing.declared_grade}
              </p>
            </div>
            <span className="text-muted-foreground shrink-0 text-xs">{formatPrice(listing.price)}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
