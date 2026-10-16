import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { buttonVariants } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/server'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { CheckoutFlow } from '@/features/orders/components/checkout-flow'

interface CheckoutEntryPageProps {
  params: Promise<{ listingId: string }>
  searchParams: Promise<{ quantity?: string; from?: string; sessionId?: string }>
}

// Buy Now checkout entry, before an order exists (/checkout/[orderId]
// resumes an existing order). Re-checks server-side that the viewer is a
// signed-in reseller, even though BuyNowForm gates the link. Passes the
// `from`/`sessionId` query values to CheckoutFlow for its Back link;
// anything unrecognized falls back to the listing.
export default async function CheckoutEntryPage({
  params,
  searchParams,
}: CheckoutEntryPageProps) {
  const { listingId } = await params
  const { quantity: quantityParam, from, sessionId } = await searchParams
  const quantity = Math.max(1, Number.parseInt(quantityParam ?? '1', 10) || 1)
  const source = from === 'live' && sessionId ? 'live' : 'listing'

  const supabase = await createClient()
  const listing = await getPublishedListingById(supabase, listingId)

  if (!listing) {
    notFound()
  }

  const viewerProfile = await getCurrentUserProfile()

  if (!viewerProfile) {
    redirect('/sign-in')
  }

  if (viewerProfile.role !== 'reseller') {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <div className="bg-warning-muted flex flex-col gap-3 rounded-lg p-4">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">Only resellers can make purchases.</p>
            <p className="text-muted-foreground text-sm">
              Supplier and reseller accounts are separate. To purchase on VintAI, create a
              reseller account using a different email address.
            </p>
          </div>
          <Link href="/sign-up" className={buttonVariants({ variant: 'default', size: 'lg', className: 'w-full' })}>
            Sign up as a reseller
          </Link>
          <Link
            href="/policies"
            className="text-muted-foreground hover:text-foreground text-center text-xs underline-offset-4 hover:underline"
          >
            Why only resellers can purchase
          </Link>
        </div>
        <Link
          href={`/listings/${listingId}`}
          className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline"
        >
          Back to listing
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6">
      <h1 className="text-3xl font-extrabold content:text-4xl">Checkout</h1>

      <CheckoutFlow
        listingId={listing.id}
        quantity={Math.min(quantity, listing.available_quantity)}
        listingTitle={listing.title}
        unitPrice={listing.price}
        declaredGrade={listing.declared_grade}
        source={source}
        sessionId={source === 'live' ? sessionId : undefined}
      />
    </div>
  )
}