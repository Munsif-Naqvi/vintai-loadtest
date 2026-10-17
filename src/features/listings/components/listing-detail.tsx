import type { ReactNode } from "react"
import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { formatPrice, formatPricePerPiece } from "@/lib/currency"
import { cn } from "@/utils/utils"
import { BuyNowForm } from "@/features/orders/components/buy-now-form"
import { GradeBadge } from "./grade-badge"
import { getListingFlag } from "../validation/listing-flag"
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
  // The live session presenting this listing right now, if any.
  liveSession?: { id: string; title: string } | null
  // The supplier's public profile (/suppliers/[id]), when they have one:
  // "Sold by" then links there. Listing detail only; cards never link it.
  supplierHref?: string | null
  // Sections under the listing ("More from this supplier", "Similar
  // items"). Rendered before the phone's pinned Buy Now bar, so it stays
  // pinned while they're scrolled.
  related?: ReactNode
}

// Same wording as the AI grading prompt's grade definitions (prompts/v2).
const GRADE_DESCRIPTION: Record<PublicListing["declared_grade"], string> = {
  A: "Good condition",
  B: "Imperfect but wearable",
  C: "Poor condition",
}

const FLAG_LABEL = { new: "New", last_one: "Only 1 left", sold_out: "Out of stock", live: "Live now" } as const

function FactBox({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="bg-linen flex flex-col gap-1 rounded-xl px-4 py-3">
      <p className="text-muted-foreground text-xs">{label}</p>
      <div className="text-sm font-semibold">{children}</div>
    </div>
  )
}

// Server Component. On phones the Buy Now controls are pinned to the
// bottom of the screen (sticky inside this component, so they never cover
// the footer); from sm up they sit in the right-hand column.
export function ListingDetail({
  listing,
  cover,
  secondaryImages,
  viewerRole,
  liveSession = null,
  supplierHref = null,
  related,
}: ListingDetailProps) {
  const isOutOfStock = listing.status === "OutOfStock"
  const flag = getListingFlag(listing, { isLive: liveSession !== null })
  const perPiece = formatPricePerPiece(listing.price, listing.pieces_per_bale)
  // A supplier only gets an explanation, which doesn't need pinning.
  const pinOnPhone = viewerRole !== "supplier"

  const buyNow = (
    <BuyNowForm
      listingId={listing.id}
      availableQuantity={listing.available_quantity}
      unitPrice={listing.price}
      viewerRole={viewerRole}
      source="listing"
    />
  )

  return (
    <div className="flex flex-col">
      <Link
        href="/listings"
        className="text-muted-foreground hover:text-foreground mb-4 inline-flex h-10 w-fit items-center gap-1 text-sm font-semibold"
      >
        ← Back to Listings
      </Link>

      <div className="grid gap-6 sm:gap-10 md:grid-cols-2 lg:gap-14">
        <div className="-mx-4 flex flex-col gap-3 sm:mx-0">
          <div className="bg-well relative aspect-square w-full overflow-hidden sm:rounded-3xl">
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover.publicUrl} alt={listing.title} className={cn("h-full w-full object-cover", isOutOfStock && "opacity-60")} />
            ) : (
              <div className="text-muted-foreground flex h-full w-full items-center justify-center text-sm">
                No image available
              </div>
            )}
            {flag && flag !== "live" && (
              <span
                className={cn(
                  "absolute top-3 left-3 inline-flex h-7 items-center rounded-md px-2.5 text-xs font-bold tracking-wide uppercase",
                  flag === "new" && "bg-primary text-primary-foreground",
                  flag === "last_one" && "bg-gold text-gold-foreground",
                  flag === "sold_out" && "bg-background text-muted-foreground ring-1 ring-border"
                )}
              >
                {FLAG_LABEL[flag]}
              </span>
            )}
          </div>
          {secondaryImages.length > 0 && (
            <div className="flex gap-2 overflow-x-auto px-4 sm:px-0">
              {secondaryImages.map((item) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={item.id}
                  src={item.publicUrl}
                  alt={listing.title}
                  className="bg-well size-18 shrink-0 rounded-xl object-cover"
                />
              ))}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          {liveSession && (
            <div className="bg-live-muted flex items-center gap-3 rounded-2xl py-2.5 pr-2.5 pl-4">
              <span aria-hidden="true" className="bg-live motion-safe:animate-pulse size-2 shrink-0 rounded-full" />
              <p className="min-w-0 flex-1 text-sm leading-snug">
                <span className="font-semibold">Being presented live now</span>
                <span className="text-muted-foreground block truncate">in &ldquo;{liveSession.title}&rdquo;</span>
              </p>
              <Link href={`/live/${liveSession.id}/watch`} className={buttonVariants({ variant: "live", className: "h-11" })}>
                Watch live
              </Link>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground font-mono text-xs tracking-[0.12em] uppercase">
              {listing.category} · {listing.brand}
            </p>
            <h1 className="text-3xl leading-[1.08] font-extrabold sm:text-4xl">{listing.title}</h1>
            {listing.supplier_display_name && (
              <p className="text-muted-foreground text-sm">
                Sold by{" "}
                {supplierHref ? (
                  <Link
                    href={supplierHref}
                    className="text-foreground focus-visible:ring-ring/50 rounded-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:underline focus-visible:ring-3"
                  >
                    {listing.supplier_display_name}
                  </Link>
                ) : (
                  <span className="text-foreground font-semibold">{listing.supplier_display_name}</span>
                )}
              </p>
            )}
          </div>

          <div className="flex items-end justify-between gap-4 border-y border-border py-4">
            <div className="flex flex-col gap-1">
              <p className="text-muted-foreground text-xs">Wholesale per bale</p>
              <p className="font-heading text-4xl leading-none font-extrabold tracking-tight sm:text-5xl">
                {formatPrice(listing.price)}
              </p>
              {perPiece && (
                <p className="text-gold-ink bg-gold-muted mt-1 w-fit rounded-md px-2 py-0.5 font-mono text-xs">
                  {perPiece} / piece
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="text-muted-foreground text-xs">Available</p>
              <p className={cn("text-xl font-bold", isOutOfStock && "text-destructive")}>
                {listing.available_quantity} {listing.available_quantity === 1 ? "bale" : "bales"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <FactBox label="Declared grade">
              <span className="flex items-center gap-2">
                <GradeBadge grade={listing.declared_grade} size="md" />
                {GRADE_DESCRIPTION[listing.declared_grade]}
              </span>
            </FactBox>
            <FactBox label="Pieces per bale">{listing.pieces_per_bale}</FactBox>
          </div>

          {listing.description && (
            <p className="text-muted-foreground leading-relaxed">{listing.description}</p>
          )}

          <div className={cn(pinOnPhone && "hidden sm:block")}>{buyNow}</div>
        </div>
      </div>

      {related}

      {pinOnPhone && (
        <div className="bg-background/95 sticky bottom-0 z-30 -mx-4 mt-6 border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-12px_24px_-18px_rgba(19,32,26,0.35)] backdrop-blur sm:hidden">
          {buyNow}
        </div>
      )}
    </div>
  )
}
