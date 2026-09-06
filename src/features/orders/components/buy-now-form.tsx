'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatPrice } from '@/lib/currency'

interface BuyNowFormProps {
  listingId: string
  availableQuantity: number
  // Same GBP unit price shown elsewhere on the listing (formatPrice);
  // needed here to keep the total live as quantity changes.
  unitPrice: number
  // Resolved server-side by the caller (getCurrentUserProfile), same as
  // before — null means not signed in.
  viewerRole: 'supplier' | 'reseller' | null
  // Checkout Navigation & App Shell refinement: which surface Buy Now
  // was clicked from — required (not defaulted) so every call site
  // states its context explicitly rather than one silently inheriting
  // the other's assumption. Encoded into the checkout URL as `from` (an
  // explicit small value, not a raw stored URL — see CheckoutFlow's own
  // comment), which is all CheckoutFlow needs to reconstruct the right
  // Back destination.
  source: 'listing' | 'live'
  // Required when source === 'live' (the live watch page always has its
  // own sessionId in scope); irrelevant otherwise.
  sessionId?: string
}

// UX simplification (2026-08-22, post-launch feedback): previously,
// clicking Buy Now revealed a quantity selector plus a SECOND button
// ("Continue to Checkout") that had to be clicked again — a genuine
// two-click flow disguised as one. Buy Now stays a single action: for
// an eligible reseller, clicking it navigates directly to the checkout
// page. The quantity stepper below (added once quantity > 1 was
// confirmed to be supported end-to-end by initiatePurchase and the
// inventory-claim RPC) doesn't reintroduce that second click — it's
// just a value picked before the one Buy Now click, not a second step.
// For a non-eligible viewer, the appropriate message renders
// immediately on page load — no click needed to reveal it either, since
// the viewer's role is already known server-side by the time this
// component renders at all.
//
// Restyled for Stage 3 (marketplace/listing-detail migration) to match
// the approved wireframe's amber CTA treatment — every branch
// condition and the availableQuantity check below are unchanged from
// before that stage.
export function BuyNowForm({
  listingId,
  availableQuantity,
  unitPrice,
  viewerRole,
  source,
  sessionId,
}: BuyNowFormProps) {
  const router = useRouter()
  const [quantity, setQuantity] = useState(1)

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
    )
  }

  // viewerRole === 'reseller'. Clamp defensively — availableQuantity can
  // only shrink between renders (stock selling out), never something
  // the stepper itself should be able to push out of range.
  const clampedQuantity = Math.min(Math.max(quantity, 1), availableQuantity)

  // Only 'live' needs sessionId carried along — 'listing' already has
  // everything CheckoutFlow needs to return to it via listingId, which
  // is already part of the checkout URL's own path.
  const checkoutParams = new URLSearchParams({ quantity: String(clampedQuantity) })
  if (source === 'live' && sessionId) {
    checkoutParams.set('from', 'live')
    checkoutParams.set('sessionId', sessionId)
  }

  function decrement() {
    setQuantity((current) => Math.max(1, current - 1))
  }

  function increment() {
    setQuantity((current) => Math.min(availableQuantity, current + 1))
  }

  function handleQuantityInput(rawValue: string) {
    const parsed = Number.parseInt(rawValue, 10)
    if (Number.isNaN(parsed)) {
      return
    }
    setQuantity(Math.min(Math.max(parsed, 1), availableQuantity))
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Only one item in stock: nothing to choose, so no stepper — a
          single-option control is unnecessary interaction. */}
      {availableQuantity > 1 && (
        <div className="flex items-center justify-between gap-3">
          <span id="buy-now-quantity-label" className="text-sm font-medium">
            Quantity
          </span>
          <div className="flex items-center gap-1.5" role="group" aria-labelledby="buy-now-quantity-label">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Decrease quantity"
              disabled={clampedQuantity <= 1}
              onClick={decrement}
            >
              −
            </Button>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={availableQuantity}
              step={1}
              value={clampedQuantity}
              aria-label="Quantity"
              onChange={(event) => handleQuantityInput(event.target.value)}
              className="h-8 w-14 text-center"
            />
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Increase quantity"
              disabled={clampedQuantity >= availableQuantity}
              onClick={increment}
            >
              +
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Total</span>
        <span className="font-semibold" aria-live="polite">
          {formatPrice(unitPrice * clampedQuantity)}
        </span>
      </div>

      <Button
        type="button"
        variant="amber"
        className="w-full"
        onClick={() => router.push(`/checkout/listing/${listingId}?${checkoutParams.toString()}`)}
      >
        Buy Now
      </Button>
    </div>
  )
}