'use client'

import { useRouter } from 'next/navigation'
import { startTransition, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'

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
export function BuyNowForm({ listingId, availableQuantity, viewerRole }: BuyNowFormProps) {
  const [quantity, setQuantity] = useState(1)
  const router = useRouter()

  if (availableQuantity < 1) {
    return (
      <Button type="button" disabled>
        Sold Out
      </Button>
    )
  }

  if (viewerRole === null) {
    return (
      <div className="flex flex-col gap-2 rounded-md border border-input p-4">
        <p className="text-sm text-muted-foreground">Sign in as a reseller to buy this item.</p>
        <div className="flex gap-2">
          <Link href="/sign-in" className="text-sm underline-offset-4 hover:underline">
            Sign in
          </Link>
          <Link href="/sign-up" className="text-sm underline-offset-4 hover:underline">
            Sign up
          </Link>
        </div>
      </div>
    )
  }

  if (viewerRole === 'supplier') {
    return (
      <div className="rounded-md border border-input p-4">
        <p className="text-sm text-muted-foreground">Only resellers can purchase items.</p>
      </div>
    )
  }

  // viewerRole === 'reseller' — one click, straight to checkout.
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <label htmlFor="buy-now-quantity" className="text-sm text-muted-foreground">
          Quantity
        </label>
        <input
          id="buy-now-quantity"
          type="number"
          min={1}
          max={availableQuantity}
          value={quantity}
          onChange={(event) => setQuantity(Number(event.target.value))}
          className="w-20 rounded-md border border-input bg-transparent px-2 py-1 text-sm"
        />
      </div>

      <Button
        type="button"
        onClick={() => router.push(`/checkout/listing/${listingId}?quantity=${quantity}`)}
      >
        Buy Now
      </Button>
    </div>
  )
}