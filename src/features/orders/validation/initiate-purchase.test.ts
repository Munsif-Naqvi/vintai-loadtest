import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/features/listings/queries/get-published-listing-by-id', () => ({ getPublishedListingById: vi.fn() }))
vi.mock('@/lib/stripe/client', () => ({ getStripeClient: vi.fn() }))
vi.mock('@/lib/google/geocoding', () => ({ recognizeAddress: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getStripeClient } from '@/lib/stripe/client'
import { recognizeAddress } from '@/lib/google/geocoding'
import { initiatePurchase } from '../actions/initiate-purchase'

const RESELLER = { id: 'buyer-1', role: 'reseller', supplier_verification_status: 'NotApplied' }
const LISTING = { id: 'listing-1', title: 'Denim Bale', price: 250.0, available_quantity: 10 }

const VALID_SHIPPING = {
  recipientName: 'Jane Reseller',
  phone: '+44 20 7946 0958',
  addressLine1: '10 Downing Street',
  addressLine2: 'Flat 3B',
  city: 'London',
  state: null,
  postalCode: 'SW1A 2AA',
  country: 'GB',
}

function makeSupabase() {
  return { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'buyer-1' } } }) } }
}
function makeStripe() {
  return { paymentIntents: { create: vi.fn().mockResolvedValue({ id: 'pi_123', client_secret: 's' }) } }
}
function makeServiceClient() {
  const single = vi.fn().mockResolvedValue({ data: { id: 'order-1' }, error: null })
  const select = vi.fn(() => ({ single }))
  const insert = vi.fn(() => ({ select }))
  return { from: vi.fn(() => ({ insert })), _insert: insert }
}

beforeEach(() => {
  vi.mocked(getProfileById).mockReset()
  vi.mocked(getPublishedListingById).mockReset()
  vi.mocked(getStripeClient).mockReset()
  vi.mocked(createServiceRoleClient).mockReset()
  vi.mocked(recognizeAddress).mockReset()
})

describe('initiatePurchase — Google recognition is NEVER a purchase gate (revised design)', () => {
  it('a genuine not_recognized outcome does NOT block checkout — order is still created', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(recognizeAddress).mockResolvedValue({ status: 'not_recognized' })
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)

    const result = await initiatePurchase('listing-1', 1, VALID_SHIPPING)

    expect(result.success).toBe(true)
    expect(stripe.paymentIntents.create).toHaveBeenCalled()
  })

  it('addressRecognized is false (not blocked, not omitted) for a genuine not_recognized outcome', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(recognizeAddress).mockResolvedValue({ status: 'not_recognized' })
    vi.mocked(getStripeClient).mockReturnValue(makeStripe() as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)

    const result = await initiatePurchase('listing-1', 1, VALID_SHIPPING)

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.addressRecognized).toBe(false)
    }
  })

  it('addressRecognized is true for a genuine recognized outcome', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(recognizeAddress).mockResolvedValue({ status: 'recognized' })
    vi.mocked(getStripeClient).mockReturnValue(makeStripe() as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)

    const result = await initiatePurchase('listing-1', 1, VALID_SHIPPING)

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.addressRecognized).toBe(true)
    }
  })

  it('addressRecognized is null (not false, not true) when Google was unavailable — distinct from a genuine not_recognized', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(recognizeAddress).mockResolvedValue({ status: 'unavailable', reason: 'network_error' })
    vi.mocked(getStripeClient).mockReturnValue(makeStripe() as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)

    const result = await initiatePurchase('listing-1', 1, VALID_SHIPPING)

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.addressRecognized).toBeNull()
    }
  })

  it('address_recognized is persisted on the order insert, matching the tri-state outcome exactly', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(recognizeAddress).mockResolvedValue({ status: 'not_recognized' })
    vi.mocked(getStripeClient).mockReturnValue(makeStripe() as any)
    const serviceClient = makeServiceClient()
    vi.mocked(createServiceRoleClient).mockReturnValue(serviceClient as any)

    await initiatePurchase('listing-1', 1, VALID_SHIPPING)

    const insertPayload = serviceClient._insert.mock.calls[0][0]
    expect(insertPayload.address_recognized).toBe(false)
  })

  it('only Zod format validation still blocks checkout — an invalid postcode is rejected before Google is ever called', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)

    const result = await initiatePurchase('listing-1', 1, { ...VALID_SHIPPING, postalCode: '' })

    expect(result.success).toBe(false)
    expect(recognizeAddress).not.toHaveBeenCalled()
  })
})

describe('initiatePurchase — GBP migration (2026-08-30)', () => {
  it('creates the Stripe PaymentIntent in GBP, not USD', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(recognizeAddress).mockResolvedValue({ status: 'recognized' })
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)

    await initiatePurchase('listing-1', 1, VALID_SHIPPING)

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'gbp' }),
      expect.anything()
    )
    expect(stripe.paymentIntents.create).not.toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'usd' }),
      expect.anything()
    )
  })

  it('charges the exact GBP amount in pence — LISTING.price (250.00) x quantity, converted correctly', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(recognizeAddress).mockResolvedValue({ status: 'recognized' })
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)

    await initiatePurchase('listing-1', 1, VALID_SHIPPING)

    // £250.00 -> 25000 pence, exactly — not an approximation, not off by
    // a rounding error.
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 25000 }),
      expect.anything()
    )
  })

  it('charges the correct total for a multi-unit purchase (quantity > 1)', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(recognizeAddress).mockResolvedValue({ status: 'recognized' })
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)

    await initiatePurchase('listing-1', 3, VALID_SHIPPING)

    // 3 x £250.00 = £750.00 -> 75000 pence.
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 75000, currency: 'gbp' }),
      expect.anything()
    )
  })

  it('the stored order total_price remains a plain GBP pounds figure (unchanged representation — only the Stripe-facing currency label and amount conversion changed)', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(recognizeAddress).mockResolvedValue({ status: 'recognized' })
    vi.mocked(getStripeClient).mockReturnValue(makeStripe() as any)
    const serviceClient = makeServiceClient()
    vi.mocked(createServiceRoleClient).mockReturnValue(serviceClient as any)

    await initiatePurchase('listing-1', 2, VALID_SHIPPING)

    const insertPayload = serviceClient._insert.mock.calls[0][0]
    expect(insertPayload.total_price).toBe(500)
    expect(insertPayload.unit_price).toBe(250)
  })
})

describe('initiatePurchase — order insert failure is now logged (diagnosability fix)', () => {
  it('logs the actual insert error to console.error rather than staying silent', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(recognizeAddress).mockResolvedValue({ status: 'recognized' })
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const single = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'column "address_line_2" does not exist' },
    })
    const select = vi.fn(() => ({ single }))
    const insert = vi.fn(() => ({ select }))
    vi.mocked(createServiceRoleClient).mockReturnValue({ from: vi.fn(() => ({ insert })) } as any)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await initiatePurchase('listing-1', 1, VALID_SHIPPING)

    expect(result.success).toBe(false)
    expect(
      consoleSpy.mock.calls.some(
        (call: [unknown, unknown?]) =>
          String(call[0]).includes('Order insert failed') &&
          JSON.stringify(call[1]).includes('address_line_2')
      )
    ).toBe(true)
    consoleSpy.mockRestore()
  })
})