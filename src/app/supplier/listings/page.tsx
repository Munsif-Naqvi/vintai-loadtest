import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getMyListings } from '@/features/listings/queries/get-my-listings'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { Card } from '@/components/ui/card'
import { buttonVariants } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { SupplierListingRow } from '@/features/listings/components/supplier-listing-row'

function EmptyIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="16" height="14" rx="2" />
      <path d="M3 9h16" />
    </svg>
  )
}

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders. This page only
// reads data for the profile the Proxy already confirmed access for.
//
// Restyled for Stage 5 (supplier listings UI migration), using the
// approved wireframe's listings-empty/listings-list screens as visual
// reference. Rendered inside AppShell (see app/supplier/layout.tsx),
// which already provides the page's outer <main>/max-width/padding —
// this page returns a plain fragment rather than a second nested
// <main>, matching the convention Stage 3 established for
// (marketplace)/page.tsx. getMyListings and every lifecycle action
// (Publish/Archive/Restore) are completely unchanged; only presentation
// moved into SupplierListingRow.
export default async function SupplierListingsPage() {
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const listings = await getMyListings(supabase, profile.id)

  // Refinement 4 (2026-08-28): getMyListings itself still selects no
  // media column (unchanged, per its own comment) — the cover is looked
  // up separately here, same "build a listing_id -> public URL map once
  // at the page level" pattern the marketplace page already established
  // for getPublishedListingCovers, just via getListingCoversByIds so it
  // also covers Draft/Archived listings (listing_media_select_own
  // permits a supplier to see their own listings' media regardless of
  // status).
  const covers = await getListingCoversByIds(
    supabase,
    listings.map((listing) => listing.id)
  )
  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from('listing-media').getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">Listings</h1>
          <p className="text-muted-foreground text-sm">
            Every Listing you've created, newest first. 
          </p>
        </div>
        <Link href="/supplier/listings/new" className={buttonVariants()}>
          New Listing
        </Link>
      </div>

      {listings.length === 0 ? (
        <Card className="py-0">
          <EmptyState
            icon={<EmptyIcon />}
            title="No listings yet"
            description="Create your first listing before you can present it live or sell it."
            action={
              <Link href="/supplier/listings/new" className={buttonVariants()}>
                Create a listing
              </Link>
            }
          />
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          {listings.map((listing) => (
            <SupplierListingRow
              key={listing.id}
              listing={listing}
              coverUrl={coverUrlByListingId.get(listing.id) ?? null}
            />
          ))}
        </Card>
      )}
    </div>
  )
}
