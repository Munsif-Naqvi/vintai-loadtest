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
  // Keeps the total live as quantity changes.
  unitPrice: number
  // null means not signed in.
  viewerRole: 'supplier' | 'reseller' | null
  // Required so each call site states its context. Passed to checkout as
  // `from` so Back returns to the right place.
  source: 'listing' | 'live'
  // Required when source === 'live'.
  sessionId?: string
}

// One click: Buy Now goes straight to checkout with the chosen quantity.
// Ineligible viewers see their message immediately, since the role is
// known server-side.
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

  // Clamp: stock can drop between renders.
  const clampedQuantity = Math.min(Math.max(quantity, 1), availableQuantity)

  // Only 'live' needs sessionId; listingId is already in the checkout path.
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
      {/* No stepper when only one item is in stock. */}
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