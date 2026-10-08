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
import { isPhoneValidForCountry, getPhoneValidationErrorMessage } from '@/data/phone'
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
  // Checkout Navigation & App Shell refinement: where this checkout was
  // entered from, so the shipping-step Back link below can return the
  // reseller to the right place instead of always assuming Listing
  // Detail. Defaults to 'listing' (this component's own prior, only
  // behavior) — every existing call site that doesn't pass this at all
  // would still work exactly as before if one ever appeared.
  source?: 'listing' | 'live'
  // Only meaningful (and only ever provided) when source === 'live'.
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

// Native <select>/<input> styling below deliberately mirrors the
// existing Input primitive's own className string — there is no
// components/ui/select.tsx primitive in this project yet, and adding
// one is out of scope for a presentation-only migration, so the native
// element is restyled by hand to look consistent with Input rather than
// introducing a new shared primitive.
const NATIVE_FIELD_CLASS =
  'h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-sm'

// One page, no navigation between shipping and payment — initiatePurchase
// already returns clientSecret + orderId directly on success, so this
// component just switches local state to render the existing
// CheckoutForm (Stripe Elements), reused completely unmodified. No new// payment implementation, no separate page for payment.

// Restyled for Stage 4 (checkout UI migration): every field now uses
// the shared Card/Field/Input primitives and design tokens (matching
// the approach established by Stage 2/3), and the shipping form is the
// first real usage of the Field primitive built in Stage 1A. State,
// handlers, validation, and every branch condition below are otherwise
// byte-for-byte the same as before this stage — including the
// deliberate Name -> Country -> Phone -> Address field ordering, which
// stays as-is rather than matching any wireframe pass that shows Phone
// before Country (country determines the calling code and the
// country-aware validation phone entry depends on).
export function CheckoutFlow({
  listingId,
  quantity,
  listingTitle,
  unitPrice,
  declaredGrade,
  source = 'listing',
  sessionId,
}: CheckoutFlowProps) {
  // Reconstructed here from listingId/sessionId, not a stored URL passed
  // through — source and sessionId are the only context carried in, per
  // this refinement's explicit "prefer an explicit source/context value
  // over storing an arbitrary URL" instruction. Falls back to the
  // listing destination (this component's original, only behavior)
  // whenever source is 'live' but sessionId is somehow missing, so a
  // malformed/partial query string can't produce a broken link.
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
                We couldn't automatically verify this address, but your order will still
                proceed. Please double-check it's correct.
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

        {/* Calling code visually separated from the local number, per
            this milestone's explicit preference — the reseller never
            types the international prefix themselves; it's derived
            entirely from the selected country. Disabled (not just
            hidden) until a country is chosen, since there is no calling
            code to show yet. Country -> Phone ordering is deliberate:
            preserved as-is even where a wireframe pass may show
            Phone -> Country, since phone entry and validation both
            depend on the country already being known. */}
        <Field label="Phone number" htmlFor="phone" required error={phoneError ?? undefined}>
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
              placeholder={shipping.country ? 'e.g. 7911 123456' : 'Select a country first'}
              value={shipping.phone}
              onChange={(event) => updateField('phone', event.target.value)}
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