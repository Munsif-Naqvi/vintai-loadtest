import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { searchMyListings } from '@/features/listings/queries/search-my-listings'
import {
  buildSupplierListingsHref,
  hasActiveSupplierListingFilters,
  parseSupplierListingFilters,
} from '@/features/listings/validation/supplier-listing-filters'
import { SupplierListingFilters } from '@/features/listings/components/supplier-listing-filters'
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

function NoMatchIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <circle cx="10" cy="10" r="6" />
      <path d="M14.5 14.5L19 19" />
    </svg>
  )
}

interface SupplierListingsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

// Auth is enforced by the proxy and authorizeRoute(). Filters (status,
// category, title search) live in the URL and are applied in the query,
// which is always scoped to this supplier.
export default async function SupplierListingsPage({ searchParams }: SupplierListingsPageProps) {
  const filters = parseSupplierListingFilters(await searchParams)
  const filtersActive = hasActiveSupplierListingFilters(filters)
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const result = await searchMyListings(supabase, profile.id, filters)

  // A failed query is an error (error.tsx, with retry), never "no listings".
  if (!result.ok) {
    throw new Error('Your listings could not be loaded.')
  }
  const listings = result.listings

  // The listings query has no media; covers come from getListingCoversByIds,
  // which also covers Draft/Archived listings.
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
          <h1 className="text-3xl font-extrabold content:text-4xl">Listings</h1>
          <p className="text-muted-foreground text-sm">
            Every listing you&apos;ve created, newest first.
          </p>
        </div>
        <Link href="/supplier/listings/new" className={buttonVariants()}>
          New Listing
        </Link>
      </div>

      <SupplierListingFilters
        key={buildSupplierListingsHref(filters)}
        filters={filters}
      />

      {listings.length === 0 && filtersActive ? (
        <Card className="py-0">
          <EmptyState
            icon={<NoMatchIcon />}
            title="No listings match these filters"
            description="Try another status or category, or a different search."
            action={
              <Link href={buildSupplierListingsHref({})} className={buttonVariants({ variant: 'outline' })}>
                Clear filters
              </Link>
            }
          />
        </Card>
      ) : listings.length === 0 ? (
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
          <p className="text-muted-foreground border-b border-border px-4 py-2.5 text-xs sm:px-5" aria-live="polite">
            {listings.length === 1 ? '1 listing' : `${listings.length} listings`}
            {filtersActive ? (listings.length === 1 ? ' matches your filters' : ' match your filters') : ''}
          </p>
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
