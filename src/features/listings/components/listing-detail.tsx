import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatPrice } from "@/lib/currency"
import { BuyNowForm } from "@/features/orders/components/buy-now-form"
import type { PublicListing } from "../types"

interface ListingMediaItem {
  id: string
  publicUrl: string
  isCover: boolean
}

interface ListingDetailProps {
  listing: PublicListing
  cover: ListingMediaItem | null
  secondaryImages: ListingMediaItem[]
  viewerRole: "supplier" | "reseller" | null
}

function FactBox({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-muted rounded-lg p-3">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="text-sm font-semibold">{value}</p>
    </div>
  )
}

// Server Component — no interactivity beyond what already existed
// before this migration (the previous implementation had no
// click-to-swap gallery either, and neither does the approved
// wireframe's own detail-photo markup, so none was added here).
// BuyNowForm is rendered exactly as before; its own logic is
// completely untouched by this stage, only its internal styling was
// touched (see that file's own comment).
//
// Two things the wireframe shows that are NOT reproduced here — the
// same two real data gaps noted in ListingCard's comment:
//   1. "Sold by [supplier name]" — no supplier join exists in
//      getPublishedListingById today.
//   2. The "supplier is live right now / Watch live" banner — no
//      connection between this query and live-session state exists.
export function ListingDetail({ listing, cover, secondaryImages, viewerRole }: ListingDetailProps) {
  const isOutOfStock = listing.status === "OutOfStock"

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div className="flex flex-col gap-3">
        <div className="bg-muted relative aspect-square w-full overflow-hidden rounded-xl">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover.publicUrl} alt={listing.title} className="h-full w-full object-cover" />
          ) : (
            <div className="text-muted-foreground flex h-full w-full items-center justify-center text-sm">
              No image available
            </div>
          )}
        </div>
        {secondaryImages.length > 0 && (
          <div className="flex gap-2">
            {secondaryImages.map((item) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={item.id}
                src={item.publicUrl}
                alt={listing.title}
                className="h-16 w-16 rounded-lg object-cover"
              />
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-4">
        <Link
          href="/listings"
          className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1 text-sm font-medium"
        >
          ← Back to Listings
        </Link>

        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs font-semibold uppercase tracking-wide">
            {listing.category} · {listing.brand}
          </p>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold">{listing.title}</h1>
            {isOutOfStock && <Badge tone="neutral">Out of Stock</Badge>}
          </div>
        </div>

        <Card className="flex-row items-center justify-between px-4 py-3.5">
          <div>
            <p className="text-muted-foreground text-xs">Wholesale per bale</p>
            <p className="text-xl font-bold">{formatPrice(listing.price)}</p>
          </div>
          <div className="text-right">
            <p className="text-muted-foreground text-xs">Available</p>
            <p className={`text-lg font-semibold ${isOutOfStock ? "text-destructive" : ""}`}>
              {listing.available_quantity}
            </p>
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-2">
          <FactBox label="Declared grade" value={listing.declared_grade} />
          <FactBox label="Pieces per bale" value={listing.pieces_per_bale} />
        </div>

        {listing.description && (
          <p className="text-muted-foreground text-sm leading-relaxed">{listing.description}</p>
        )}

        <BuyNowForm
          listingId={listing.id}
          availableQuantity={listing.available_quantity}
          unitPrice={listing.price}
          viewerRole={viewerRole}
          source="listing"
        />
      </div>
    </div>
  )
}