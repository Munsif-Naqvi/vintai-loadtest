import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatPrice } from "@/lib/currency"
import type { PublicListing } from "../types"
import type { ListingGrade } from "../validation/create-listing"

const GRADE_TONE: Record<ListingGrade, "success" | "info" | "warning"> = {
  A: "success",
  B: "info",
  C: "warning",
}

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
// One thing the approved wireframe shows that is deliberately NOT
// reproduced here — a real data gap, not an omission of convenience: a
// "Live now" indicator on listings whose supplier is currently
// broadcasting. There is no connection between the marketplace query
// and live-session state today; that would need a genuinely new join,
// not a styling change.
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
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">
              {formatPrice(listing.price)}{" "}
              <span className="text-muted-foreground text-xs font-normal">/ bale</span>
            </p>
            {/* Grade is A/B/C — the badge shows exactly that letter,
                never a "Declared grade:" prefix. Tone mirrors the
                wireframe's mapping: A -> success, B -> info; C uses the
                existing warning tone. */}
            <Badge tone={GRADE_TONE[listing.declared_grade]}>
              {listing.declared_grade}
            </Badge>
          </div>
          <p className="text-muted-foreground truncate text-xs">
            {listing.supplier_display_name ?? listing.brand}
          </p>
        </div>
      </Card>
    </Link>
  )
}