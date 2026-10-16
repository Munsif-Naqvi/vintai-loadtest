import { Card } from "@/components/ui/card"
import { formatPrice, formatPricePerPiece } from "@/lib/currency"
import { cn } from "@/utils/utils"
import { BuyNowForm } from "@/features/orders/components/buy-now-form"
import { GradeBadge } from "@/features/listings/components/grade-badge"
import type { PublicListing } from "@/features/listings/types"

interface PresentedListingPanelProps {
  listing: PublicListing
  viewerRole: "supplier" | "reseller" | null
  // Passed to BuyNowForm so checkout's Back link returns to this session.
  sessionId: string
  // True when the page pins its own Buy Now bar on phones.
  hideBuyOnPhone?: boolean
}

// BuyNowForm handles Sold Out, sign-in prompts and non-reseller viewers.
export function PresentedListingPanel({ listing, viewerRole, sessionId, hideBuyOnPhone = false }: PresentedListingPanelProps) {
  const isOutOfStock = listing.available_quantity < 1
  const perPiece = formatPricePerPiece(listing.price, listing.pieces_per_bale)

  return (
    <Card className="gap-0 overflow-hidden rounded-2xl py-0">
      <div className="border-border flex flex-col gap-1.5 border-b px-4 py-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-live font-mono text-[11px] font-medium tracking-[0.12em] uppercase">On screen now</p>
          <GradeBadge grade={listing.declared_grade} />
        </div>
        <p className="text-lg leading-snug font-bold">{listing.title}</p>
        <p className="text-muted-foreground text-sm">
          {listing.category} · {listing.brand} · {listing.pieces_per_bale} pcs
        </p>
      </div>

      <div className="border-border flex items-end justify-between border-b px-4 py-4">
        <div>
          <p className="text-muted-foreground text-xs">Wholesale per bale</p>
          <p className="font-heading text-3xl font-extrabold tracking-tight">{formatPrice(listing.price)}</p>
          {perPiece && <p className="text-gold-ink font-mono text-xs">{perPiece}/pc</p>}
        </div>
        <div className="text-right">
          <p className="text-muted-foreground text-xs">Available</p>
          <p className={cn("text-xl font-bold", isOutOfStock && "text-destructive")}>{listing.available_quantity}</p>
        </div>
      </div>

      <div className={cn("flex flex-col gap-2 px-4 py-4", hideBuyOnPhone && "hidden sm:flex")}>
        <BuyNowForm
          key={listing.id}
          listingId={listing.id}
          availableQuantity={listing.available_quantity}
          unitPrice={listing.price}
          viewerRole={viewerRole}
          source="live"
          sessionId={sessionId}
        />
      </div>
      <p className="text-muted-foreground border-border border-t px-4 py-3 text-center text-[11px]">
        Buying refers to the item currently on screen. If the supplier switches items, this
        updates instantly.
      </p>
    </Card>
  )
}
