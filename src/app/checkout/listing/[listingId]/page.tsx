import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { CheckoutFlow } from '@/features/orders/components/checkout-flow'

interface CheckoutEntryPageProps {
  params: Promise<{ listingId: string }>
  searchParams: Promise<{ quantity?: string }>
}

// Entry point for Buy Now (2026-08-22 restructure) — reached BEFORE an
// order exists, unlike /checkout/[orderId] (which remains a reload/
// resume fallback for an order that's already been created). This page
// fetches the listing summary and confirms the viewer is an eligible,
// signed-in reseller server-side; CheckoutFlow (client) then owns the
// rest of the experience — shipping form, then payment — as one
// continuous page, without navigating away in between.
//
// Defense in depth: BuyNowForm already gates who ever clicks through to
// this URL, but this page doesn't trust that — a direct/bookmarked visit
// is re-checked here independently, same as every other protected page
// in this project.
export default async function CheckoutEntryPage({
  params,
  searchParams,
}: CheckoutEntryPageProps) {
  const { listingId } = await params
  const { quantity: quantityParam } = await searchParams
  const quantity = Math.max(1, Number.parseInt(quantityParam ?? '1', 10) || 1)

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
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">Only resellers can purchase items.</p>
        <Link href={`/listings/${listingId}`} className="text-sm underline-offset-4 hover:underline">
          Back to listing
        </Link>
      </main>
    )
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Link
          href={`/listings/${listingId}`}
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          ← Back to listing
        </Link>
        <h1 className="text-2xl font-semibold">Checkout</h1>
      </div>

      <CheckoutFlow
        listingId={listing.id}
        quantity={Math.min(quantity, listing.available_quantity)}
        listingTitle={listing.title}
        unitPrice={listing.price}
        declaredGrade={listing.declared_grade}
      />
    </main>
  )
}