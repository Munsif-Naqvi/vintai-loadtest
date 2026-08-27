import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getListingForEdit } from '@/features/listings/queries/get-listing-for-edit'
import { EditListingForm } from '@/features/listings/components/edit-listing-form'
import { ListingStatusBadge } from '@/features/listings/components/listing-status-badge'

interface EditListingPageProps {
  params: Promise<{ listingId: string }>
}

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders. Ownership of the
// specific listing is enforced by getListingForEdit()'s query itself
// (id + supplier_id), not by trusting the route param.
//
// Restyled for Stage 5 (supplier listings UI migration), using the
// approved wireframe's listing-edit screen as visual reference. Rendered
// inside AppShell, which already provides the page's outer <main>/
// max-width/padding — this page returns a plain narrow container
// rather than a second nested <main>. getListingForEdit is unchanged.
export default async function EditListingPage({ params }: EditListingPageProps) {
  const { listingId } = await params

  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const listing = await getListingForEdit(supabase, listingId, profile.id)

  if (!listing) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-muted-foreground text-sm">
          This listing does not exist, or you do not have permission to edit it.
        </p>
        <Link
          href="/supplier/listings"
          className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
        >
          ← Back to My Listings
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <Link
        href="/supplier/listings"
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
      >
        ← Back to Listings
      </Link>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold">Edit listing</h1>
          <ListingStatusBadge status={listing.status} />
        </div>
        <p className="text-muted-foreground text-sm">{listing.title}</p>
      </div>

      <EditListingForm listing={listing} />
    </div>
  )
}
