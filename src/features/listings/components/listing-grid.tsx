import { EmptyState } from "@/components/ui/empty-state"
import { ListingCard } from "./listing-card"
import type { PublicListing } from "../types"

interface ListingGridProps {
  listings: PublicListing[]
  coverUrlByListingId: Map<string, string>
}

function BoxIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="16" height="14" rx="2" />
      <path d="M3 9h16" />
    </svg>
  )
}

// Receives already-fetched data as plain props — no query, no Supabase
// reference of any kind lives in this file. Pure composition of
// EmptyState (Stage 1A) and ListingCard (this feature's own card).
export function ListingGrid({ listings, coverUrlByListingId }: ListingGridProps) {
  if (listings.length === 0) {
    return (
      <EmptyState
        icon={<BoxIcon />}
        title="Nothing published yet"
        description="Suppliers haven't listed any inventory yet. Check back soon."
      />
    )
  }

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {listings.map((listing) => (
        <ListingCard
          key={listing.id}
          listing={listing}
          coverUrl={coverUrlByListingId.get(listing.id) ?? null}
        />
      ))}
    </div>
  )
}