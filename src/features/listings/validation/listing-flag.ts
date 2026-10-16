// The single flag a listing card shows, first match wins:
//   live      presented right now in a session that is live
//   sold_out  status OutOfStock
//   last_one  exactly one bale available
//   new       created within NEW_LISTING_DAYS (there is no published_at;
//             created_at is also what New Arrivals sorts by)
// Live state isn't part of the listing row; the page passes it in.

export const NEW_LISTING_DAYS = 7

export type ListingFlag = 'live' | 'sold_out' | 'last_one' | 'new'

export interface ListingFlagInput {
  status: string
  available_quantity: number
  created_at: string
}

export function getListingFlag(
  listing: ListingFlagInput,
  { isLive = false, nowMs = Date.now() }: { isLive?: boolean; nowMs?: number } = {}
): ListingFlag | null {
  if (isLive) return 'live'
  if (listing.status === 'OutOfStock') return 'sold_out'
  if (listing.available_quantity === 1) return 'last_one'

  const createdMs = Date.parse(listing.created_at)
  if (Number.isFinite(createdMs) && nowMs - createdMs < NEW_LISTING_DAYS * 24 * 60 * 60 * 1000 && createdMs <= nowMs) {
    return 'new'
  }
  return null
}
