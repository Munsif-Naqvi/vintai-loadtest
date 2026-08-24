'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { initiatePurchase } from '../actions/initiate-purchase'
import { formatPrice } from '@/lib/currency'
import { CheckoutForm } from './checkout-form'
import { COUNTRIES } from '@/data/countries'
import { isPhoneValidForCountry, getPhoneValidationErrorMessage } from '@/data/phone'
import { getCountryCallingCode } from 'libphonenumber-js'
import type { CountryCode } from 'libphonenumber-js'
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
  const [paymentOutcome, setPaymentOutcome] = useState<'Paid' | 'Payment Failed' | null>(null)
  // Immediate client-side feedback only — never what actually blocks
  // submission. The server (shippingSchema's own country-aware check,
  // via the exact same isPhoneValidForCountry function) is what's
  // authoritative; this exists purely so a reseller sees a problem
  // before waiting on a round trip, not instead of the server check.
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [orderInfo, setOrderInfo] = useState<{ orderId: string; clientSecret: string } | null>(
    null
  )

  const totalPrice = unitPrice * quantity

  function updateField<K extends keyof ShippingInput>(field: K, value: string) {
    setShipping((current) => ({ ...current, [field]: value }))
  }

  // Country changing resets phone entirely, per this milestone's
  // explicit requirement — a number that was valid/meaningful under the
  // old country's numbering plan is not silently reinterpreted under
  // the new one; the reseller re-enters it deliberately instead.
  function handleCountryChange(value: string) {
    setShipping((current) => ({ ...current, country: value, phone: '' }))
    setPhoneError(null)
  }

  // Non-blocking: only ever sets a message for immediate feedback. Real
  // enforcement is server-side (shippingSchema), which independently
  // re-parses using the exact same underlying library — this never
  // substitutes for that, per this milestone's explicit "do not trust
  // ... a client-generated normalized number" requirement (nothing here
  // is even sent to the server; it's purely a local hint).
  function handlePhoneBlur() {
    if (!shipping.phone || !shipping.country) {
      setPhoneError(null)
      return
    }
    if (!isPhoneValidForCountry(shipping.phone, shipping.country)) {
      setPhoneError(getPhoneValidationErrorMessage(shipping.country))
    } else {
      setPhoneError(null)
    }
  }

  // Defensive wrapper, not called directly in JSX — every one of the 43
  // codes offered by the dropdown was individually confirmed against
  // libphonenumber-js before being included in COUNTRIES, so this
  // should never actually hit the catch branch in practice; still
  // guarded rather than letting a thrown error crash the render.
  function displayCallingCode(countryCode: string): string {
    try {
      return `+${getCountryCallingCode(countryCode as CountryCode)}`
    } catch {
      return ''
    }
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
        {/* Back-navigation fix (2026-08-23), completed: step-aware while
            payment is in progress (back returns to the shipping step,
            local state, nothing re-fetched), and now also outcome-aware
            once CheckoutForm's own authoritative polling resolves —
            onResolved is CheckoutForm's own terminal result, not a
            second source of truth. Only a genuine Paid outcome swaps to
            "Back to listings" (real navigation) — Payment Failed keeps
            "Back to shipping details" available, since retrying with
            corrected info is the more useful action there than sending
            the buyer away. */}
        {paymentOutcome === 'Paid' ? (
          <Link
            href="/"
            className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            ← Back to listings
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setStep('shipping')}
            className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            ← Back to shipping details
          </button>
        )}

        <div className="rounded-md border border-input p-4">
          <p className="font-medium">{listingTitle}</p>
          <p className="text-sm text-muted-foreground">
            Qty {quantity} · Grade {declaredGrade} · {formatPrice(totalPrice)}
          </p>
          {addressRecognized === true && (
            <p className="mt-2 text-sm text-emerald-600">✓ Shipping address recognized</p>
          )}
          {addressRecognized === false && (
            <p className="mt-2 text-sm text-muted-foreground">
              We couldn't automatically verify this address, but your order will still
              proceed — please double-check it's correct.
            </p>
          )}
        </div>

        <CheckoutForm
          orderId={orderInfo.orderId}
          clientSecret={orderInfo.clientSecret}
          onResolved={setPaymentOutcome}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <Link
        href={`/listings/${listingId}`}
        className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        ← Back to listing
      </Link>

      <div className="rounded-md border border-input p-4">
        <p className="font-medium">{listingTitle}</p>
        <p className="text-sm text-muted-foreground">
          Qty {quantity} · Grade {declaredGrade}
        </p>
        <p className="text-sm font-medium">Total: {formatPrice(totalPrice)}</p>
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
          <Label htmlFor="country">Country</Label>
          <select
            id="country"
            required
            value={shipping.country}
            onChange={(event) => handleCountryChange(event.target.value)}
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
          <Label htmlFor="phone">Phone number</Label>
          {/* Calling code visually separated from the local number,
              per this milestone's explicit preference — the reseller
              never types the international prefix themselves; it's
              derived entirely from the selected country. Disabled
              (not just hidden) until a country is chosen, since there
              is no calling code to show yet. */}
          <div className="flex items-center gap-2">
            <span className="flex h-9 items-center rounded-md border border-input bg-muted px-3 text-sm text-muted-foreground">
              {shipping.country ? displayCallingCode(shipping.country) || '+--' : '+--'}
            </span>
            <Input
              id="phone"
              type="tel"
              required
              disabled={!shipping.country}
              maxLength={50}
              placeholder={shipping.country ? 'e.g. 7911 123456' : 'Select a country first'}
              value={shipping.phone}
              onChange={(event) => updateField('phone', event.target.value)}
              onBlur={handlePhoneBlur}
              className="flex-1"
            />
          </div>
          {phoneError && (
            <p role="alert" className="text-xs text-destructive">
              {phoneError}
            </p>
          )}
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