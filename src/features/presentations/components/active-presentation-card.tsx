import { Card } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { formatPrice } from "@/lib/currency"
import type { Listing } from "@/features/listings/types"

interface ActivePresentationCardProps {
  listing: Listing | null
}

function BroadcastIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <rect x="2" y="4" width="15" height="10" rx="2" />
      <path d="M6 8l3 2-3 2" />
    </svg>
  )
}

// Maps the wireframe's .active-listing-card onto real data: `listing`
// is found by the caller (present/page.tsx) in the already-fetched
// getMyListings() result via activePresentation.listing_id — no new
// query, no supplier-side re-derivation of what "active" means (that's
// still entirely getActivePresentation()/presentations.md's ended_at IS
// NULL rule). null simply means nothing is currently presented, which
// this renders as the wireframe's own "Nothing presenting yet" state
// rather than an empty/broken-looking card.
export function ActivePresentationCard({ listing }: ActivePresentationCardProps) {
  if (!listing) {
    return (
      <EmptyState
        icon={<BroadcastIcon />}
        title="Nothing presenting yet"
        description="Pick a listing below to start presenting it to your viewers."
        className="bg-card border-border rounded-xl border py-8"
      />
    )
  }

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="bg-brand-amber/10 border-brand-amber border-b-2 px-4 py-3.5">
        <p className="text-brand-amber mb-1 text-[10px] font-extrabold tracking-wide uppercase">
          Currently presenting
        </p>
        <p className="text-base font-extrabold">{listing.title}</p>
        <p className="text-muted-foreground mt-0.5 text-xs">
          Lot of {listing.pieces_per_bale} · {listing.available_quantity} remaining ·{" "}
          {formatPrice(listing.price)}/item · Grade {listing.declared_grade} declared
        </p>
      </div>
    </Card>
  )
}
