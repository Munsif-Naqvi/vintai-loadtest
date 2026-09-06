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
//
// Restyled for Stage 4 (checkout UI migration) — heading/spacing scale
// matched to other route headers (e.g. the marketplace listing page);
// every data fetch, redirect, and role check below is unchanged.
//
// Checkout Navigation & App Shell refinement: now wrapped by
// checkout/layout.tsx's AppShell (this page itself renders a plain
// <div>, not a second <main>, matching every other AppShell-wrapped
// page) and reads the entry context BuyNowForm encodes in the query
// string (`from`/`sessionId`) to pass through to CheckoutFlow, which
// uses it to point its own Back link at the right destination. `from`
// is deliberately a small explicit enum-like value, not a raw stored
// URL — the actual destination URL is reconstructed here/in
// CheckoutFlow from listingId (already in the route) and sessionId
// (only present when from === 'live'), per this refinement's own
// "prefer an explicit source/context value over storing an arbitrary
// URL" instruction. Anything other than a recognized `from` value —
// including a direct/bookmarked visit with no `from` at all — falls
// through to CheckoutFlow's own default ('Back to Listing'), which is
// always valid since listingId is a required part of this route.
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
          <Link href="/sign-up" className={buttonVariants({ variant: 'amber', className: 'w-full' })}>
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
      <h1 className="text-xl font-bold">Checkout</h1>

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