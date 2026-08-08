import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/queries/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getListingForEdit } from '@/features/listings/queries/get-listing-for-edit'
import { EditListingForm } from '@/features/listings/components/edit-listing-form'

interface EditListingPageProps {
  params: Promise<{ listingId: string }>
}

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders. Ownership of the
// specific listing is enforced by getListingForEdit()'s query itself
// (id + supplier_id), not by trusting the route param.
export default async function EditListingPage({ params }: EditListingPageProps) {
  const { listingId } = await params

  const profile = await getCurrentUserProfile()

  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          Unable to load your profile.
        </p>
      </main>
    )
  }

  const supabase = await createClient()
  const listing = await getListingForEdit(supabase, listingId, profile.id)

  if (!listing) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          This listing does not exist, or you do not have permission to edit it.
        </p>
        <Link
          href="/supplier/listings"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Back to My Listings
        </Link>
      </main>
    )
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-8 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Edit Listing</h1>
        <p className="text-sm text-muted-foreground">
          Status: {listing.status} — editing does not change this.
        </p>
      </div>

      <EditListingForm listing={listing} />
    </main>
  )
}