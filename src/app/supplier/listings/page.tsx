import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { formatPrice } from '@/lib/currency'
import { getMyListings } from '@/features/listings/queries/get-my-listings'
import { PublishListingButton } from '@/features/listings/components/publish-listing-button'
import { ArchiveListingButton } from '@/features/listings/components/archive-listing-button'
import { RestoreListingButton } from '@/features/listings/components/restore-listing-button'

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders. This page only
// reads data for the profile the Proxy already confirmed access for.
export default async function SupplierListingsPage() {
  const profile = await getCurrentUserProfile()

  // Defensive only, same as the existing /supplier page — not a second
  // authorization policy.
  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          Unable to load your profile.
        </p>
      </main>
    )
  }

  const supabase = await createClient()
  const listings = await getMyListings(supabase, profile.id)

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">My Listings</h1>
        <Link
          href="/supplier/listings/new"
          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:opacity-90"
        >
          Create Listing
        </Link>
      </div>

      {listings.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          You haven&apos;t created any listings yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {listings.map((listing) => (
            <li
              key={listing.id}
              className="flex flex-col gap-1 rounded-md border border-input p-4"
            >
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-medium">{listing.title}</h2>
                <span className="text-xs uppercase text-muted-foreground">
                  {listing.status}
                </span>
              </div>

              <p className="text-sm text-muted-foreground">
                {listing.brand} · {listing.category} · Grade {listing.declared_grade}
              </p>

              <p className="text-sm text-muted-foreground">
                {formatPrice(listing.price)} / bale · {listing.available_quantity}{' '}
                bales available
              </p>

              <div className="flex items-center justify-between gap-4">
                <p className="text-xs text-muted-foreground">
                  Created {new Date(listing.created_at).toLocaleDateString()}
                </p>
                <div className="flex items-center gap-3">
                  <Link
                    href={`/supplier/listings/${listing.id}/edit`}
                    className="text-xs text-muted-foreground underline-offset-4 hover:underline"
                  >
                    Edit
                  </Link>
                  <Link
                    href={`/supplier/listings/${listing.id}/media`}
                    className="text-xs text-muted-foreground underline-offset-4 hover:underline"
                  >
                    Media
                  </Link>
                  {listing.status === 'Draft' && (
                    <PublishListingButton listingId={listing.id} />
                  )}
                  {(listing.status === 'Draft' || listing.status === 'Published') && (
                    <ArchiveListingButton listingId={listing.id} />
                  )}
                  {listing.status === 'Archived' && (
                    <RestoreListingButton listingId={listing.id} />
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}