'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'

interface BuyNowFormProps {
  listingId: string
  availableQuantity: number
  // Resolved server-side by the caller (getCurrentUserProfile), same as
  // before — null means not signed in.
  viewerRole: 'supplier' | 'reseller' | null
}

// UX simplification (2026-08-22, post-launch feedback): previously,
// clicking Buy Now revealed a quantity selector plus a SECOND button
// ("Continue to Checkout") that had to be clicked again — a genuine
// two-click flow disguised as one. Buy Now is now a single action: for
// an eligible reseller, clicking it navigates directly to the checkout
// page (quantity defaults to 1 — no longer chosen on this page at all;
// this keeps the fix minimal and matches what was actually asked for).
// For a non-eligible viewer, the appropriate message renders
// immediately on page load — no click needed to reveal it either, since
// the viewer's role is already known server-side by the time this
// component renders at all.
//
// Restyled for Stage 3 (marketplace/listing-detail migration) to match
// the approved wireframe's amber CTA treatment — every branch
// condition, the router.push call, and the availableQuantity check
// below are completely unchanged from before this stage.
export function BuyNowForm({ listingId, availableQuantity, viewerRole }: BuyNowFormProps) {
  const router = useRouter()

  if (availableQuantity < 1) {
    return (
      <Button type="button" disabled className="w-full">
        Sold Out
      </Button>
    )
  }

  if (viewerRole === null) {
    return (
      <div className="bg-warning-muted flex flex-col gap-3 rounded-lg p-4">
        <p className="text-sm">Sign in as a reseller to buy this item.</p>
        <div className="flex gap-2">
          <Link href="/sign-in" className={buttonVariants({ variant: 'secondary', className: 'flex-1' })}>
            Sign in
          </Link>
          <Link href="/sign-up" className={buttonVariants({ variant: 'amber', className: 'flex-1' })}>
            Sign up
          </Link>
        </div>
      </div>
    )
  }

  if (viewerRole === 'supplier') {
    return (
      <div className="bg-muted rounded-lg p-4">
        <p className="text-muted-foreground text-sm">Only resellers can purchase items.</p>
      </div>
    )
  }

  // viewerRole === 'reseller' — one click, straight to checkout.
  return (
    <Button
      type="button"
      variant="amber"
      className="w-full"
      onClick={() => router.push(`/checkout/listing/${listingId}?quantity=1`)}
    >
      Buy Now
    </Button>
  )
}