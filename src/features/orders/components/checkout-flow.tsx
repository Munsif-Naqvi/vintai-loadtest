'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { initiatePurchase } from '../actions/initiate-purchase'
import { CheckoutForm } from './checkout-form'
import { COUNTRIES } from '@/data/countries'
import type { ShippingInput } from '../types'

interface CheckoutFlowProps {
  listingId: string
  quantity: number
  listingTitle: string
  unitPrice: number
  declaredGrade: 'A' | 'B'
}

const EMPTY_SHIPPING: ShippingInput = {
  recipientName: '',
  phone: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  postalCode: '',
  country: '',
}

type FlowStep = 'shipping' | 'payment'

// One page, no navigation between shipping and payment — initiatePurchase
// already returns clientSecret + orderId directly on success, so this
// component just switches local state to render the existing
// CheckoutForm (Stripe Elements), reused completely unmodified. No new
// payment implementation, no separate page for payment.
export function CheckoutFlow({
  listingId,
  quantity,
  listingTitle,
  unitPrice,
  declaredGrade,
}: CheckoutFlowProps) {
  const [step, setStep] = useState<FlowStep>('shipping')
  const [shipping, setShipping] = useState<ShippingInput>(EMPTY_SHIPPING)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [addressRecognized, setAddressRecognized] = useState<boolean | null>(null)
  const [orderInfo, setOrderInfo] = useState<{ orderId: string; clientSecret: string } | null>(
    null
  )

  const totalPrice = unitPrice * quantity

  function updateField<K extends keyof ShippingInput>(field: K, value: string) {
    setShipping((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmitShipping() {
    setErrorMessage(null)
    setAddressRecognized(null)
    setIsSubmitting(true)

    // A single loading state covering the whole call — initiatePurchase
    // does both address recognition and PaymentIntent creation in one
    // server round trip, so there's no separate client-visible phase to
    // distinguish between "checking the address" and "starting payment"
    // without splitting that into two requests. Deliberately not doing
    // that split — it would be new architecture for a loading-state
    // nuance, not a real requirement.
    const result = await initiatePurchase(listingId, quantity, shipping)

    setIsSubmitting(false)

    if (!result.success) {
      setErrorMessage(result.error)
      return
    }

    // Never a block — Google's outcome is purely informational here.
    // true shows a positive confirmation, false shows a soft note (never
    // an error), null (Google unavailable) shows nothing at all.
    setAddressRecognized(result.addressRecognized)
    setOrderInfo({ orderId: result.orderId, clientSecret: result.clientSecret })
    setStep('payment')
  }

  if (step === 'payment' && orderInfo) {
    return (
      <div className="flex flex-col gap-4">
        <div className="rounded-md border border-input p-4">
          <p className="font-medium">{listingTitle}</p>
          <p className="text-sm text-muted-foreground">
            Qty {quantity} · Grade {declaredGrade} · ${totalPrice.toFixed(2)}
          </p>
          {addressRecognized === true && (
            <p className="mt-2 text-sm text-emerald-600">✓ Shipping address recognized</p>
          )}
          {addressRecognized === false && (
            <p className="mt-2 text-sm text-muted-foreground">
              We couldn&apos;t automatically verify this address, but your order will still
              proceed — please double-check it&apos;s correct.
            </p>
          )}
        </div>

        <CheckoutForm orderId={orderInfo.orderId} clientSecret={orderInfo.clientSecret} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border border-input p-4">
        <p className="font-medium">{listingTitle}</p>
        <p className="text-sm text-muted-foreground">
          Qty {quantity} · Grade {declaredGrade}
        </p>
        <p className="text-sm font-medium">Total: ${totalPrice.toFixed(2)}</p>
      </div>

      <fieldset className="flex flex-col gap-3" disabled={isSubmitting}>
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
          <Label htmlFor="phone">Phone number</Label>
          <Input
            id="phone"
            type="tel"
            required
            maxLength={50}
            value={shipping.phone}
            onChange={(event) => updateField('phone', event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="country">Country</Label>
          <select
            id="country"
            required
            value={shipping.country}
            onChange={(event) => updateField('country', event.target.value)}
            className="rounded-md border border-input bg-transparent px-3 py-2 text-sm"
          >
            <option value="" disabled>
              Select a country
            </option>
            {COUNTRIES.map((country) => (
              <option key={country.code} value={country.code}>
                {country.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="addressLine1">Address line 1</Label>
          <Input
            id="addressLine1"
            required
            maxLength={500}
            value={shipping.addressLine1}
            onChange={(event) => updateField('addressLine1', event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="addressLine2">Address line 2 (optional)</Label>
          <Input
            id="addressLine2"
            maxLength={500}
            value={shipping.addressLine2 ?? ''}
            onChange={(event) => updateField('addressLine2', event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="city">City / Town</Label>
          <Input
            id="city"
            required
            maxLength={200}
            value={shipping.city}
            onChange={(event) => updateField('city', event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="state">County / Region / State (optional)</Label>
          <Input
            id="state"
            maxLength={200}
            value={shipping.state ?? ''}
            onChange={(event) => updateField('state', event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="postalCode">Postcode / ZIP code</Label>
          <Input
            id="postalCode"
            required
            maxLength={50}
            value={shipping.postalCode}
            onChange={(event) => updateField('postalCode', event.target.value)}
          />
        </div>
      </fieldset>

      <Button type="button" onClick={handleSubmitShipping} disabled={isSubmitting}>
        {isSubmitting ? 'Verifying address…' : 'Continue to Payment'}
      </Button>

      {errorMessage && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage}
        </p>
      )}
    </div>
  )
}