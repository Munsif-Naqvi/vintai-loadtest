import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatPrice } from "@/lib/currency"
import type { PublicListing } from "../types"

interface ListingCardProps {
  listing: PublicListing
  coverUrl: string | null
}

// Feature-owned composition — knows what a VintAI listing actually is,
// unlike the generic Card/Badge primitives it builds on. The whole card
// is a single Link with no nested interactive element inside it
// (matching the approved wireframe's own catalog-card structure
// exactly), which is what makes the entire card safely clickable
// without creating invalid nested-interactive markup.
//
// Two things the approved wireframe shows that are deliberately NOT
// reproduced here — real data gaps, not omissions of convenience:
//   1. The supplier's business name ("DenimKing Manchester") — the
//      current getPublishedListings()/PublicListing type has no
//      supplier join at all.
//   2. A "Live now" indicator on listings whose supplier is currently
//      broadcasting — there is no connection between the marketplace
//      query and live-session state today; this would need a genuinely
//      new join, not a styling change.
// Both are reported in this stage's final summary rather than
// fabricated or silently dropped without mention.
export function ListingCard({ listing, coverUrl }: ListingCardProps) {
  const isOutOfStock = listing.status === "OutOfStock"

  return (
    <Link
      href={`/listings/${listing.id}`}
      className="group focus-visible:ring-ring block overflow-hidden rounded-xl outline-none focus-visible:ring-3"
    >
      <Card className="gap-0 overflow-hidden py-0 transition-colors group-hover:border-foreground/30">
        <div className="bg-muted relative aspect-[3/4] w-full overflow-hidden">
          {isOutOfStock && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/40">
              <Badge tone="neutral" className="bg-background/90">
                Out of Stock
              </Badge>
            </div>
          )}
          {coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverUrl}
              alt={listing.title}
              className={`h-full w-full object-cover ${isOutOfStock ? "opacity-50" : ""}`}
            />
          ) : (
            <div className="text-muted-foreground flex h-full w-full items-center justify-center text-xs">
              No image
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1 p-3.5">
          <p className="truncate text-sm font-semibold">{listing.title}</p>
          <p className="text-sm font-semibold">
            {formatPrice(listing.price)}{" "}
            <span className="text-muted-foreground text-xs font-normal">/ bale</span>
          </p>
          <p className="text-muted-foreground truncate text-xs">{listing.brand}</p>
        </div>
      </Card>
    </Link>
  )
}