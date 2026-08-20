'use client'

import { startTransition, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { startCheckout } from '../actions/start-checkout'
import type { ShippingInput } from '../types'

interface BuyNowFormProps {
  listingId: string
  availableQuantity: number
  // The viewer's role as already resolved server-side by the listing
  // page (getCurrentUserProfile) — null means not signed in. Passed down
  // rather than re-fetched here so this decision is made once, server-
  // side, and this component never needs its own auth check.
  viewerRole: 'supplier' | 'reseller' | null
}

const EMPTY_SHIPPING: ShippingInput = {
  recipientName: '',
  phone: '',
  address: '',
  city: '',
  state: null,
  postalCode: null,
  country: '',
}

// UX fix (2026-08-21): the shipping form previously rendered
// unconditionally for every visitor to a listing page — signed-out
// visitors and suppliers included, even though only a signed-in reseller
// can ever actually complete a purchase. Now the Buy Now button is
// always shown (same label, always clickable), and clicking it reveals
// one of three things depending on who's viewing:
//  - not signed in -> a prompt to sign in/sign up, no form
//  - signed in as a supplier -> a message that only resellers can buy,
//    no form
//  - signed in as a reseller -> the shipping form, exactly as before
// This is a role-based UI gate only, not a new security boundary —
// initiatePurchase's own role check (profile.role !== 'reseller') is,
// and remains, the actual enforcement regardless of what this component
// shows or hides.
export function BuyNowForm({ listingId, availableQuantity, viewerRole }: BuyNowFormProps) {
  const [hasClickedBuyNow, setHasClickedBuyNow] = useState(false)
  const [quantity, setQuantity] = useState(1)
  const [shipping, setShipping] = useState<ShippingInput>(EMPTY_SHIPPING)
  const [isPending, setIsPending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  function updateField<K extends keyof ShippingInput>(field: K, value: string) {
    setShipping((current) => ({ ...current, [field]: value || null }))
  }

  function handleSubmitPurchase() {
    setErrorMessage(null)
    setIsPending(true)

    startTransition(async () => {
      const result = await startCheckout(listingId, quantity, shipping)
      // startCheckout redirects on success — Next.js implements that as
      // a thrown control-flow signal, so this line only runs at all on
      // the failure path.
      setIsPending(false)
      if (!result.success) {
        setErrorMessage(result.error)
      }
    })
  }

  if (!hasClickedBuyNow) {
    return (
      <Button
        type="button"
        onClick={() => setHasClickedBuyNow(true)}
        disabled={availableQuantity < 1}
      >
        {availableQuantity < 1 ? 'Sold Out' : 'Buy Now'}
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

  // viewerRole === 'reseller' from here on — the actual purchase form.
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

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Shipping details</legend>

        <div className="flex flex-col gap-1">
          <Label htmlFor="recipientName">Recipient name</Label>
          <Input
            id="recipientName"
            required
            maxLength={200}
            value={shipping.recipientName}
            onChange={(event) => updateField('recipientName', event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="phone">Phone</Label>
          <Input
            id="phone"
            required
            maxLength={50}
            value={shipping.phone}
            onChange={(event) => updateField('phone', event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="address">Address</Label>
          <Input
            id="address"
            required
            maxLength={500}
            value={shipping.address}
            onChange={(event) => updateField('address', event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="city">City</Label>
          <Input
            id="city"
            required
            maxLength={200}
            value={shipping.city}
            onChange={(event) => updateField('city', event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="state">State / Province (optional)</Label>
          <Input
            id="state"
            maxLength={200}
            value={shipping.state ?? ''}
            onChange={(event) => updateField('state', event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="postalCode">Postal code (optional)</Label>
          <Input
            id="postalCode"
            maxLength={50}
            value={shipping.postalCode ?? ''}
            onChange={(event) => updateField('postalCode', event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="country">Country</Label>
          <Input
            id="country"
            required
            maxLength={100}
            value={shipping.country}
            onChange={(event) => updateField('country', event.target.value)}
          />
        </div>
      </fieldset>

      <Button type="button" onClick={handleSubmitPurchase} disabled={isPending}>
        {isPending ? 'Starting…' : 'Confirm Purchase'}
      </Button>

      {errorMessage && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage}
        </p>
      )}
    </div>
  )
}