'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { initiatePurchase } from '../actions/initiate-purchase'
import { formatPrice } from '@/lib/currency'
import { CheckoutForm } from './checkout-form'
import { COUNTRIES } from '@/data/countries'
import {
  formatPhoneInternational,
  getPhoneExample,
  getPhoneValidationErrorMessage,
  isPhoneValidForCountry,
} from '@/data/phone'
import { getCountryCallingCode } from 'libphonenumber-js'
import type { CountryCode } from 'libphonenumber-js'
import type { ShippingInput } from '../types'
import type { ListingGrade } from '@/features/listings/validation/create-listing'

interface CheckoutFlowProps {
  listingId: string
  quantity: number
  listingTitle: string
  unitPrice: number
  declaredGrade: ListingGrade
  // Where checkout was entered from, so Back returns there. Defaults to 'listing'.
  source?: 'listing' | 'live'
  // Only provided when source === 'live'.
  sessionId?: string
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

// No Select primitive yet, so native fields copy Input's styling.
const NATIVE_FIELD_CLASS =
  'h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-sm'

// Shipping then payment on one page: initiatePurchase returns
// clientSecret + orderId, and this switches to CheckoutForm (Stripe
// Elements). Field order is Name -> Country -> Phone -> Address on
// purpose: phone entry and validation depend on the country.
export function CheckoutFlow({
  listingId,
  quantity,
  listingTitle,
  unitPrice,
  declaredGrade,
  source = 'listing',
  sessionId,
}: CheckoutFlowProps) {
  // Built from source/sessionId (never a stored URL); falls back to the
  // listing if sessionId is missing.
  const backToEntry =
    source === 'live' && sessionId
      ? { href: `/live/${sessionId}/watch`, label: 'Back to Live' }
      : { href: `/listings/${listingId}`, label: 'Back to Listing' }

  const [step, setStep] = useState<FlowStep>('shipping')
  const [shipping, setShipping] = useState<ShippingInput>(EMPTY_SHIPPING)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [addressRecognized, setAddressRecognized] = useState<boolean | null>(null)
  const [paymentOutcome, setPaymentOutcome] = useState<'Paid' | 'Payment Failed' | null>(null)
  // Instant feedback only; shippingSchema on the server is authoritative.
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [orderInfo, setOrderInfo] = useState<{ orderId: string; clientSecret: string } | null>(
    null
  )

  const totalPrice = unitPrice * quantity

  function updateField<K extends keyof ShippingInput>(field: K, value: string) {
    setShipping((current) => ({ ...current, [field]: value }))
  }

  // Changing country clears the phone so it's never reinterpreted under
  // a different numbering plan.
  function handleCountryChange(value: string) {
    setShipping((current) => ({ ...current, country: value, phone: '' }))
    setPhoneError(null)
  }

  // Errors appear on blur, not while typing, but an error clears as soon
  // as the number becomes valid.
  function handlePhoneChange(value: string) {
    updateField('phone', value)
    if (phoneError && isPhoneValidForCountry(value, shipping.country)) {
      setPhoneError(null)
    }
  }

  // Local hint only; nothing normalized here is sent to the server.
  function handlePhoneBlur() {
    if (!shipping.phone || !shipping.country) {
      setPhoneError(null)
      return
    }
    if (!isPhoneValidForCountry(shipping.phone, shipping.country)) {
      setPhoneError(getPhoneValidationErrorMessage(shipping.country, shipping.phone))
    } else {
      setPhoneError(null)
    }
  }

  // The calling code is shown beside the field and added automatically, so
  // the hint says so; once the number is valid it shows the number as it
  // will be saved instead.
  function phoneHint(): string | undefined {
    if (!shipping.country) {
      return undefined
    }
    const confirmed = shipping.phone
      ? formatPhoneInternational(shipping.phone, shipping.country)
      : null
    if (confirmed) {
      return `✓ We'll use ${confirmed}`
    }
    const callingCode = displayCallingCode(shipping.country)
    return callingCode
      ? `${callingCode} is added for you. Enter the number as you'd dial it locally.`
      : undefined
  }

  // Every offered country was checked against libphonenumber-js, but
  // guard anyway so a throw can't crash the render.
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

    // One loading state: address recognition and PaymentIntent creation
    // happen in a single round trip.
    const result = await initiatePurchase(listingId, quantity, shipping)

    setIsSubmitting(false)

    if (!result.success) {
      setErrorMessage(result.error)
      return
    }

    // Informational only: true confirms, false is a soft note, null shows nothing.
    setAddressRecognized(result.addressRecognized)
    setOrderInfo({ orderId: result.orderId, clientSecret: result.clientSecret })
    setStep('payment')
  }

  if (step === 'payment' && orderInfo) {
    return (
      <div className="flex flex-col gap-4">
        {/* While paying, Back returns to shipping (local state). After a
            Paid outcome it becomes "Back to listings"; a failed payment
            keeps "Back to shipping details" so the buyer can retry. */}
        {paymentOutcome === 'Paid' ? (
          <Link
            href="/listings"
            className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
          >
            ← Back to listings
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setStep('shipping')}
            className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
          >
            ← Back to shipping details
          </button>
        )}

        <Card className="gap-2 py-4">
          <CardContent>
            <p className="font-medium">{listingTitle}</p>
            <p className="text-muted-foreground text-sm">
              Qty {quantity} · Grade {declaredGrade} · {formatPrice(totalPrice)}
            </p>
            {addressRecognized === true && (
              <p className="text-success mt-2 text-sm">✓ Shipping address recognized</p>
            )}
            {addressRecognized === false && (
              <p className="text-muted-foreground mt-2 text-sm">
                We couldn&apos;t automatically verify this address, but your order will still
                proceed. Please double-check it&apos;s correct.
              </p>
            )}
          </CardContent>
        </Card>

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
        href={backToEntry.href}
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
      >
        ← {backToEntry.label}
      </Link>

      <Card className="gap-2 py-4">
        <CardContent>
          <p className="font-medium">{listingTitle}</p>
          <p className="text-muted-foreground text-sm">
            Qty {quantity} · Grade {declaredGrade}
          </p>
          <p className="text-sm font-semibold">Total: {formatPrice(totalPrice)}</p>
        </CardContent>
      </Card>

      <fieldset className="flex flex-col gap-3" disabled={isSubmitting}>
        <legend className="text-sm font-semibold">Shipping details</legend>

        <Field label="Recipient name" htmlFor="recipientName" required>
          <Input
            id="recipientName"
            required
            maxLength={200}
            value={shipping.recipientName}
            onChange={(event) => updateField('recipientName', event.target.value)}
          />
        </Field>

        <Field label="Country" htmlFor="country" required>
          <select
            id="country"
            required
            value={shipping.country}
            onChange={(event) => handleCountryChange(event.target.value)}
            className={NATIVE_FIELD_CLASS}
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
        </Field>

        {/* Calling code comes from the selected country and is shown
            separately; disabled until a country is chosen. */}
        <Field
          label="Phone number"
          htmlFor="phone"
          required
          hint={phoneHint()}
          error={phoneError ?? undefined}
        >
          <div className="flex items-center gap-2">
            <span className="border-input bg-muted text-muted-foreground flex h-8 items-center rounded-lg border px-2.5 text-sm">
              {shipping.country ? displayCallingCode(shipping.country) || '+--' : '+--'}
            </span>
            <Input
              id="phone"
              type="tel"
              required
              disabled={!shipping.country}
              maxLength={50}
              placeholder={phonePlaceholder(shipping.country)}
              value={shipping.phone}
              onChange={(event) => handlePhoneChange(event.target.value)}
              onBlur={handlePhoneBlur}
              className="flex-1"
            />
          </div>
        </Field>

        <Field label="Address line 1" htmlFor="addressLine1" required>
          <Input
            id="addressLine1"
            required
            maxLength={500}
            value={shipping.addressLine1}
            onChange={(event) => updateField('addressLine1', event.target.value)}
          />
        </Field>

        <Field label="Address line 2 (optional)" htmlFor="addressLine2">
          <Input
            id="addressLine2"
            maxLength={500}
            value={shipping.addressLine2 ?? ''}
            onChange={(event) => updateField('addressLine2', event.target.value)}
          />
        </Field>

        <Field label="City / Town" htmlFor="city" required>
          <Input
            id="city"
            required
            maxLength={200}
            value={shipping.city}
            onChange={(event) => updateField('city', event.target.value)}
          />
        </Field>

        <Field label="County / Region / State (optional)" htmlFor="state">
          <Input
            id="state"
            maxLength={200}
            value={shipping.state ?? ''}
            onChange={(event) => updateField('state', event.target.value)}
          />
        </Field>

        <Field label="Postcode / ZIP code" htmlFor="postalCode" required>
          <Input
            id="postalCode"
            required
            maxLength={50}
            value={shipping.postalCode}
            onChange={(event) => updateField('postalCode', event.target.value)}
          />
        </Field>
      </fieldset>

      <Button type="button" onClick={handleSubmitShipping} disabled={isSubmitting}>
        {isSubmitting ? 'Verifying address…' : 'Continue to Payment'}
      </Button>

      {errorMessage && (
        <p role="alert" className="text-destructive text-sm">
          {errorMessage}
        </p>
      )}
    </div>
  )
}
function phonePlaceholder(countryCode: string): string {
  if (!countryCode) {
    return 'Select a country first'
  }
  const example = getPhoneExample(countryCode)
  return example ? `e.g. ${example}` : ''
}
