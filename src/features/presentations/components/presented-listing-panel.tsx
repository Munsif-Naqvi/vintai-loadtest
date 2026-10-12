import { Card } from "@/components/ui/card"
import { formatPrice } from "@/lib/currency"
import { BuyNowForm } from "@/features/orders/components/buy-now-form"
import type { PublicListing } from "@/features/listings/types"

interface PresentedListingPanelProps {
  listing: PublicListing
  viewerRole: "supplier" | "reseller" | null
  // Passed to BuyNowForm so checkout's Back link returns to this session.
  sessionId: string
}

// BuyNowForm handles Sold Out, sign-in prompts and non-reseller viewers.
export function PresentedListingPanel({ listing, viewerRole, sessionId }: PresentedListingPanelProps) {
  const isOutOfStock = listing.available_quantity < 1

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="border-border flex flex-col gap-1 border-b px-4 py-3.5">
        <p className="text-muted-foreground text-[10px] font-bold tracking-wide uppercase">
          On screen now
        </p>
        <p className="text-base font-extrabold">{listing.title}</p>
        <p className="text-muted-foreground text-xs">
          {listing.brand} · {listing.category} · Grade {listing.declared_grade}
        </p>
      </div>

      <div className="border-border flex items-end justify-between border-b px-4 py-3.5">
        <div>
          <p className="text-muted-foreground text-xs">Wholesale per bale</p>
          <p className="text-2xl font-extrabold tracking-tight">{formatPrice(listing.price)}</p>
        </div>
        <div className="text-right">
          <p className="text-muted-foreground text-xs uppercase tracking-wide">Available</p>
          <p className={`text-lg font-extrabold ${isOutOfStock ? "text-destructive" : ""}`}>
            {listing.available_quantity}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2 px-4 py-3.5">
        <BuyNowForm
          listingId={listing.id}
          availableQuantity={listing.available_quantity}
          unitPrice={listing.price}
          viewerRole={viewerRole}
          source="live"
          sessionId={sessionId}
        />
        <p className="text-muted-foreground text-center text-[11px]">
          Buying refers to the item currently on screen. If the supplier switches items, this
          updates instantly.
        </p>
      </div>
    </Card>
  )
}
