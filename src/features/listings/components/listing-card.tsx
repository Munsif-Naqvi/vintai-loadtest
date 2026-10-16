import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatPrice } from "@/lib/currency"
import type { ListingCardData } from "../types"
import type { ListingGrade } from "../validation/create-listing"

const GRADE_TONE: Record<ListingGrade, "success" | "info" | "warning"> = {
  A: "success",
  B: "info",
  C: "warning",
}

interface ListingCardProps {
  listing: ListingCardData
  coverUrl: string | null
}

// The whole card is one Link with nothing interactive inside it. No
// "Live now" indicator yet: the marketplace query has no live-session
// data.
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
            {/* Just the grade letter. A -> success, B -> info, C -> warning. */}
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