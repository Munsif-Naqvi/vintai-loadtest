import Link from "next/link"
import { formatPrice, formatPricePerPiece } from "@/lib/currency"
import { cn } from "@/utils/utils"
import { RatingSummary } from "@/features/reviews/components/rating-summary"
import type { ListingRating } from "@/features/reviews/types"
import { GradeBadge } from "./grade-badge"
import { getListingFlag, type ListingFlag } from "../validation/listing-flag"
import type { ListingCardData } from "../types"

interface ListingCardProps {
  listing: ListingCardData
  coverUrl: string | null
  // True while the listing is presented in a session that is live now.
  // Supplied by the page (live state isn't part of the listing row).
  isLive?: boolean
  // This listing's own rating (verified listing reviews), shown under the
  // price; null/absent when it has none, so no zero is ever shown.
  rating?: ListingRating | null
}

const FLAG: Record<ListingFlag, { label: string; className: string }> = {
  live: { label: "Live now", className: "bg-live text-live-foreground" },
  sold_out: { label: "Out of stock", className: "bg-background text-muted-foreground ring-1 ring-border" },
  last_one: { label: "Only 1 left", className: "bg-gold text-gold-foreground" },
  new: { label: "New", className: "bg-primary text-primary-foreground" },
}

// The whole card is one Link with nothing interactive inside it. One flag
// at most (see getListingFlag for the order).
export function ListingCard({ listing, coverUrl, isLive = false, rating = null }: ListingCardProps) {
  const isOutOfStock = listing.status === "OutOfStock"
  const flag = getListingFlag(listing, { isLive })
  const perPiece = formatPricePerPiece(listing.price, listing.pieces_per_bale)

  return (
    <Link
      href={`/listings/${listing.id}`}
      className="group focus-visible:ring-ring/50 relative flex flex-col gap-3 rounded-2xl outline-none focus-visible:ring-3"
    >
      <div className="bg-well group-hover:bg-muted relative aspect-[4/5] w-full overflow-hidden rounded-2xl transition-colors">
        {coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverUrl}
            alt={listing.title}
            className={cn(
              "h-full w-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.03]",
              isOutOfStock && "opacity-50"
            )}
          />
        ) : (
          <div className="text-muted-foreground flex h-full w-full items-center justify-center text-xs">
            No image
          </div>
        )}
        {flag && (
          <span
            className={cn(
              "absolute top-2.5 left-2.5 inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[11px] font-bold tracking-wide uppercase",
              FLAG[flag].className
            )}
          >
            {flag === "live" && (
              <span aria-hidden="true" className="motion-safe:animate-pulse size-1.5 rounded-full bg-current" />
            )}
            {FLAG[flag].label}
          </span>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="line-clamp-2 text-sm leading-snug font-semibold sm:text-[15px]">{listing.title}</p>
        <div className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs sm:text-[13px]">
          <GradeBadge grade={listing.declared_grade} />
          <span className="shrink-0">{listing.pieces_per_bale} pcs</span>
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <span className="hidden truncate sm:inline">{listing.supplier_display_name ?? listing.brand}</span>
        </div>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-heading text-lg font-bold tracking-tight sm:text-xl">
            {formatPrice(listing.price)}
            <span className="sr-only"> per bale</span>
          </span>
          {perPiece && <span className="text-gold-ink font-mono text-[11px] sm:text-xs">{perPiece}/pc</span>}
        </p>
        {rating && <RatingSummary average={rating.average} count={rating.count} className="sm:text-[13px]" />}
      </div>
    </Link>
  )
}
