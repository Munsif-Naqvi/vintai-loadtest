'use client'

import { startTransition, useState } from 'react'
import { Button } from '@/components/ui/button'
import { startCheckout } from '../actions/start-checkout'

interface BuyNowFormProps {
  listingId: string
  availableQuantity: number
}

// Sends only listingId + quantity to the server — no price, no total, no
// inventory figure. availableQuantity is used here purely as a soft UI
// hint for the input's max attribute; it is never treated as
// authoritative and enforces nothing (initiatePurchase/the atomic claim
// RPC are the actual enforcement, unchanged by this UI).
//
// Calls startCheckout directly (not via useActionState/a <form>), same
// pattern as other simple button-triggered server action calls elsewhere
// in this project (e.g. LiveGradingPanel's capture flow) — startCheckout
// itself redirects on success, so there is no local "success" state to
// hold; only a pending flag and an error message for the failure case.
export function BuyNowForm({ listingId, availableQuantity }: BuyNowFormProps) {
  const [quantity, setQuantity] = useState(1)
  const [isPending, setIsPending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  function handleBuyNow() {
    setErrorMessage(null)
    setIsPending(true)

    startTransition(async () => {
      const result = await startCheckout(listingId, quantity)
      // startCheckout redirects on success — Next.js implements that as
      // a thrown control-flow signal, so this line only runs at all on
      // the failure path.
      setIsPending(false)
      if (!result.success) {
        setErrorMessage(result.error)
      }
    })
  }

  return (
    <div className="flex flex-col gap-2">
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

      <Button type="button" onClick={handleBuyNow} disabled={isPending || availableQuantity < 1}>
        {isPending ? 'Starting…' : availableQuantity < 1 ? 'Sold Out' : 'Buy Now'}
      </Button>

      {errorMessage && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage}
        </p>
      )}
    </div>
  )
}