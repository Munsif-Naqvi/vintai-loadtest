import Link from "next/link"
import { ListingStatusBadge } from "./listing-status-badge"
import { PublishListingButton } from "./publish-listing-button"
import { ArchiveListingButton } from "./archive-listing-button"
import { RestoreListingButton } from "./restore-listing-button"
import type { Listing } from "../types"

interface SupplierListingRowProps {
  listing: Listing
  coverUrl: string | null
}

function PlaceholderThumbIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <circle cx="5.5" cy="6.5" r="1" />
      <path d="M14 10l-3.5-3.5L6 11" />
    </svg>
  )
}

// One row of the supplier's listings table.
// - coverUrl is looked up by the page (getMyListings has no media);
//   falls back to a placeholder icon.
// - Shows available_quantity only for Published/OutOfStock ("—"
//   otherwise). There's no "original quantity" for an "x / y" display.
// - Keeps every lifecycle action, not just Edit. Edit is also where
//   images are managed.
export function SupplierListingRow({ listing, coverUrl }: SupplierListingRowProps) {
  const showQuantity = listing.status === "Published" || listing.status === "OutOfStock"

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 sm:gap-4 sm:px-5">
      <div className="bg-muted text-muted-foreground relative flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md">
        {coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <PlaceholderThumbIcon />
        )}
      </div>

      <div className="min-w-0 flex-1 basis-40">
        <p className="truncate text-sm font-semibold">{listing.title}</p>
        <p className="text-muted-foreground truncate text-xs">
          Grade {listing.declared_grade} · {listing.brand} · {listing.category}
        </p>
      </div>

      <div className="text-muted-foreground shrink-0 text-sm whitespace-nowrap">
        {showQuantity ? `${listing.available_quantity} available` : "—"}
      </div>

      <ListingStatusBadge status={listing.status} />

      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Link
          href={`/supplier/listings/${listing.id}/edit`}
          className="text-muted-foreground hover:text-foreground text-xs font-semibold underline-offset-4 hover:underline"
        >
          Edit
        </Link>
        {listing.status === "Draft" && <PublishListingButton listingId={listing.id} />}
        {(listing.status === "Draft" || listing.status === "Published") && (
          <ArchiveListingButton listingId={listing.id} />
        )}
        {listing.status === "Archived" && <RestoreListingButton listingId={listing.id} />}
      </div>
    </div>
  )
}
