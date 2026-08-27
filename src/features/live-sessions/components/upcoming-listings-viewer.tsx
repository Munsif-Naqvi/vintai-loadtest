import { Card } from "@/components/ui/card"
import { formatPrice } from "@/lib/currency"
import type { UpcomingListing } from "../queries/get-upcoming-listings-for-live-session"

interface UpcomingListingsViewerProps {
  listings: UpcomingListing[]
}

// Read-only, viewer-facing presentation of the exact same
// getUpcomingListingsForLiveSession result LiveViewerExperience already
// fetches/subscribes to — this component adds no query, no ordering, no
// filtering of its own. Rendered as a plain, unnumbered list
// deliberately: presentations.md/live-sessions.md are explicit that this
// data is a supplier's optional presentation announcement, not a
// purchase queue or reservation — so unlike the supplier-only
// UpcomingListingsManager (which needs Add/Remove controls), this omits
// any position number, ordinal, or "next up" framing that could read as
// queue/priority semantics. Items are shown in whatever order the query
// already returns them in.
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
