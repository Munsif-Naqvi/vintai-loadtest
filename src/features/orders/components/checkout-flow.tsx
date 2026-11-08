'use client'

import { useEffect, useState } from 'react'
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
  getPhoneExample,
  getPhoneValidationErrorMessage,
  isPhoneClearlyWrong,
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

// How long the buyer can pause on an invalid phone number before it's
// shown as an error.
const PHONE_PAUSE_MS = 1000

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
  // Set once an error has been shown; from then on the phone is checked on
  // every keystroke, so a fix turns it valid and a new mistake turns it red.
  const [phoneCheckedLive, setPhoneCheckedLive] = useState(false)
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
    setPhoneCheckedLive(false)
  }

  // An invalid number left untouched for a moment is shown as an error
  // without the buyer having to leave the field.
  useEffect(() => {
    if (phoneCheckedLive || !shipping.phone || !shipping.country) {
      return
    }
    if (isPhoneValidForCountry(shipping.phone, shipping.country)) {
      return
    }
    const timer = setTimeout(() => {
      setPhoneError(getPhoneValidationErrorMessage(shipping.country, shipping.phone))
      setPhoneCheckedLive(true)
    }, PHONE_PAUSE_MS)
    return () => clearTimeout(timer)
  }, [shipping.phone, shipping.country, phoneCheckedLive])

  // Valid shows straight away; invalid waits until the number is clearly
  // wrong, the buyer pauses (see the effect below) or leaves the field, so
  // nobody is shown red while still typing. Local hint only; the server
  // validates again.
  function showPhoneError(phone: string) {
    setPhoneError(getPhoneValidationErrorMessage(shipping.country, phone))
    setPhoneCheckedLive(true)
  }

  function handlePhoneChange(value: string) {
    updateField('phone', value)
    if (!value || isPhoneValidForCountry(value, shipping.country)) {
      setPhoneError(null)
    } else if (phoneCheckedLive || isPhoneClearlyWrong(value, shipping.country)) {
      showPhoneError(value)
    }
  }

  function handlePhoneBlur() {
    if (shipping.phone && !isPhoneValidForCountry(shipping.phone, shipping.country)) {
      showPhoneError(shipping.phone)
    }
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

  const phoneIsValid =
    Boolean(shipping.country && shipping.phone) &&
    isPhoneValidForCountry(shipping.phone, shipping.country)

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
        <Field label="Phone number" htmlFor="phone" required error={phoneError ?? undefined}>
          <div className="flex items-center gap-2">
            <span className="border-input bg-muted text-muted-foreground flex h-8 items-center rounded-lg border px-2.5 text-sm">
              {shipping.country ? displayCallingCode(shipping.country) || '+--' : '+--'}
            </span>
            {/* Valid is a check mark plus a success border, so it reads
                differently from the focus outline and doesn't rely on
                colour alone. Invalid uses Input's aria-invalid styling. */}
            <div className="relative flex-1">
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
                aria-invalid={phoneError ? true : undefined}
                aria-describedby={phoneIsValid ? 'phone-valid' : undefined}
                className={
                  phoneIsValid
                    ? 'border-success focus-visible:border-success pr-8'
                    : undefined
                }
              />
              {phoneIsValid && (
                <>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="text-success pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2"
                  >
                    <path d="M3 8.5l3.5 3.5L13 5" />
                  </svg>
                  <span id="phone-valid" className="sr-only">
                    Valid phone number
                  </span>
                </>
              )}
            </div>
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
