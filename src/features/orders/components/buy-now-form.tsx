'use client'

import { useId, useState } from 'react'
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
  // The form can render twice on a page (pinned phone bar + desktop column).
  const quantityLabelId = useId()

  if (availableQuantity < 1) {
    return (
      <Button type="button" size="lg" disabled className="w-full">
        Sold Out
      </Button>
    )
  }

  if (viewerRole === null) {
    return (
      <div className="bg-linen flex flex-col gap-3 rounded-2xl p-4">
        <p className="text-sm font-medium">Sign in as a reseller to buy this item.</p>
        <div className="flex gap-2">
          <Link href="/sign-in" className={buttonVariants({ variant: 'outline', size: 'lg', className: 'flex-1' })}>
            Sign in
          </Link>
          <Link href="/sign-up" className={buttonVariants({ size: 'lg', className: 'flex-1' })}>
            Sign up
          </Link>
        </div>
      </div>
    )
  }

  if (viewerRole === 'supplier') {
    return (
      <div className="bg-linen flex flex-col gap-3 rounded-2xl p-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">Only resellers can make purchases.</p>
          <p className="text-muted-foreground text-sm">
            Supplier and reseller accounts are separate. To purchase on VintAI, create a
            reseller account using a different email address.
          </p>
        </div>
        <Link href="/sign-up" className={buttonVariants({ size: 'lg', className: 'w-full' })}>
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

  const total = formatPrice(unitPrice * clampedQuantity)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {/* No stepper when only one item is in stock. */}
        {availableQuantity > 1 && (
          <div
            className="border-input flex h-12 shrink-0 items-center rounded-full border"
            role="group"
            aria-labelledby={quantityLabelId}
          >
            <span id={quantityLabelId} className="sr-only">
              Quantity
            </span>
            <button
              type="button"
              aria-label="Decrease quantity"
              disabled={clampedQuantity <= 1}
              onClick={decrement}
              className="hover:bg-muted flex size-11 items-center justify-center rounded-full text-lg disabled:opacity-30"
            >
              −
            </button>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={availableQuantity}
              step={1}
              value={clampedQuantity}
              aria-label="Quantity"
              onChange={(event) => handleQuantityInput(event.target.value)}
              className="h-10 w-10 border-0 p-0 text-center font-semibold [appearance:textfield] focus-visible:ring-0 [&::-webkit-inner-spin-button]:appearance-none"
            />
            <button
              type="button"
              aria-label="Increase quantity"
              disabled={clampedQuantity >= availableQuantity}
              onClick={increment}
              className="hover:bg-muted flex size-11 items-center justify-center rounded-full text-lg disabled:opacity-30"
            >
              +
            </button>
          </div>
        )}

        <Button
          type="button"
          size="lg"
          className="min-w-0 flex-1"
          onClick={() => router.push(`/checkout/listing/${listingId}?${checkoutParams.toString()}`)}
        >
          Buy now · {total}
        </Button>
      </div>
      <p className="sr-only" aria-live="polite">
        Total {total}
      </p>
      <p className="text-muted-foreground text-center text-xs">
        Fixed price. You&apos;ll confirm your shipping address before paying.
      </p>
    </div>
  )
}
