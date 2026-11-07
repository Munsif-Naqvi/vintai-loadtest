import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/features/listings/queries/get-published-listing-by-id', () => ({ getPublishedListingById: vi.fn() }))
vi.mock('@/lib/stripe/client', () => ({ getStripeClient: vi.fn() }))
vi.mock('@/lib/google/geocoding', () => ({ recognizeAddress: vi.fn() }))

import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getPublishedListingById } from '../../../features/listings/queries/get-published-listing-by-id'
import { getStripeClient } from '../../../lib/stripe/client'
import { recognizeAddress } from '../../../lib/google/geocoding'
import { initiatePurchaseCore } from '../server/initiate-purchase-core'

const RESELLER = { id: 'buyer-1', role: 'reseller', supplier_verification_status: 'NotApplied' }
const LISTING = { id: 'listing-1', title: 'Denim Bale', price: 19.99, available_quantity: 5 }
const SHIPPING = {
  recipientName: 'Jane Reseller',
  phone: '+44 20 7946 0958',
  addressLine1: '10 Downing Street',
  addressLine2: 'Flat 3B',
  city: 'London',
  state: null,
  postalCode: 'SW1A 2AA',
  country: 'GB',
}

let piSeq = 0
function stripeMock() {
  const stripe = {
    paymentIntents: {
      create: vi.fn(async () => ({ id: `pi_${++piSeq}`, client_secret: `pi_${piSeq}_secret_x` })),
      cancel: vi.fn(async () => ({})),
    },
  }
  vi.mocked(getStripeClient).mockReturnValue(stripe as never)
  return stripe
}

function serviceMock(result: { data: unknown; error: unknown } = { data: { id: 'order-1' }, error: null }) {
  const single = vi.fn(async () => result)
  const select = vi.fn(() => ({ single }))
  const insert = vi.fn(() => ({ select }))
  const client = { from: vi.fn(() => ({ insert })) }
  vi.mocked(createServiceRoleClient).mockReturnValue(client as never)
  return { client, insert, select }
}

// The user client: any write or RPC here would be a reservation.
const userClient = { from: vi.fn(), rpc: vi.fn(), auth: { getUser: vi.fn() } }

const buy = (input: Partial<{ listingId: string; quantity: number; shipping: unknown }> = {}, userId = 'buyer-1') =>
  initiatePurchaseCore({ supabase: userClient as never, user: { id: userId } }, {
    listingId: 'listing-1',
    quantity: 3,
    shipping: SHIPPING as never,
    ...input,
  } as never)

beforeEach(() => {
  piSeq = 0
  userClient.from.mockReset()
  userClient.rpc.mockReset()
  vi.mocked(getProfileById).mockReset().mockResolvedValue(RESELLER as never)
  vi.mocked(getPublishedListingById).mockReset().mockResolvedValue(LISTING as never)
  vi.mocked(recognizeAddress).mockReset().mockResolvedValue({ status: 'recognized' } as never)
  vi.mocked(createServiceRoleClient).mockReset()
  vi.mocked(getStripeClient).mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('initiatePurchaseCore (shared core)', () => {
  it('valid reseller checkout: manual-capture GBP PaymentIntent for the DB price, then a Pending order', async () => {
    const stripe = stripeMock()
    const { insert } = serviceMock()

    const result = await buy()

    expect(result).toEqual({ success: true, clientSecret: 'pi_1_secret_x', orderId: 'order-1', addressRecognized: true })
    // 3 × £19.99 = £59.97 = 5997 pence.
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      {
        amount: 5997,
        currency: 'gbp',
        capture_method: 'manual',
        metadata: { listingId: 'listing-1', buyerId: 'buyer-1', quantity: '3' },
      },
      { idempotencyKey: expect.any(String) }
    )
    expect(insert).toHaveBeenCalledWith({
      listing_id: 'listing-1',
      buyer_id: 'buyer-1',
      quantity: 3,
      unit_price: 19.99,
      total_price: 59.97,
      listing_title: 'Denim Bale',
      status: 'Pending',
      stripe_payment_intent_id: 'pi_1',
      recipient_name: 'Jane Reseller',
      phone: '+442079460958',
      address: '10 Downing Street',
      address_line_2: 'Flat 3B',
      city: 'London',
      state: null,
      postal_code: 'SW1A 2AA',
      country: 'GB',
      address_recognized: true,
    })
  })

  it('reads the listing through ctx.supabase and reserves nothing (the webhook claims inventory)', async () => {
    stripeMock()
    serviceMock()

    await buy()

    expect(getPublishedListingById).toHaveBeenCalledWith(userClient, 'listing-1')
    expect(userClient.rpc).not.toHaveBeenCalled()
    expect(userClient.from).not.toHaveBeenCalled()
  })

  it('two buyers racing for the last unit: both get a Pending order and their own PaymentIntent; nothing is decremented here', async () => {
    vi.mocked(getPublishedListingById).mockResolvedValue({ ...LISTING, available_quantity: 1 } as never)
    const stripe = stripeMock()
    serviceMock()

    const results = await Promise.all([buy({ quantity: 1 }, 'buyer-1'), buy({ quantity: 1 }, 'buyer-2')])

    expect(results.every((r) => r.success)).toBe(true)
    expect(stripe.paymentIntents.create).toHaveBeenCalledTimes(2)
    expect(userClient.rpc).not.toHaveBeenCalled()
  })

  it.each([
    ['a supplier', { ...RESELLER, role: 'supplier', supplier_verification_status: 'Verified' }, 'Only resellers can make purchases.'],
    ['no profile', null, 'No business profile found for this account.'],
  ])('%s: rejected before any lookup or payment', async (_name, profile, error) => {
    vi.mocked(getProfileById).mockResolvedValue(profile as never)
    const stripe = stripeMock()

    expect(await buy()).toEqual({ success: false, error })
    expect(getPublishedListingById).not.toHaveBeenCalled()
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled()
  })

  it.each([0, -1, 1.5])('quantity %s: rejected', async (quantity) => {
    expect(await buy({ quantity })).toEqual({ success: false, error: 'Quantity must be a positive whole number.' })
    expect(recognizeAddress).not.toHaveBeenCalled()
  })

  it.each([
    ['missing recipient', { ...SHIPPING, recipientName: '' }],
    ['phone invalid for the country', { ...SHIPPING, phone: '12345' }],
    ['unknown country', { ...SHIPPING, country: 'ZZ' }],
  ])('invalid shipping (%s): rejected before address recognition, the listing or payment', async (_name, shipping) => {
    const stripe = stripeMock()

    const result = await buy({ shipping })

    expect(result.success).toBe(false)
    expect(recognizeAddress).not.toHaveBeenCalled()
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled()
  })

  it.each([
    ['recognized', 'recognized', true],
    ['not recognized (never a gate)', 'not_recognized', false],
    ['unavailable (not checked)', 'unavailable', null],
  ])('address %s: order still created, stored as %s', async (_name, status, stored) => {
    vi.mocked(recognizeAddress).mockResolvedValue({ status } as never)
    stripeMock()
    const { insert } = serviceMock()

    const result = await buy()

    expect(result).toMatchObject({ success: true, addressRecognized: stored })
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ address_recognized: stored }))
  })

  it('unavailable or unpublished listing: rejected, no payment', async () => {
    vi.mocked(getPublishedListingById).mockResolvedValue(null)
    const stripe = stripeMock()

    expect(await buy()).toEqual({ success: false, error: 'This listing is not available for purchase.' })
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled()
  })

  it('quantity above available stock: rejected, no payment', async () => {
    const stripe = stripeMock()

    expect(await buy({ quantity: 6 })).toEqual({ success: false, error: 'Not enough stock available for this quantity.' })
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled()
  })

  it('Stripe PaymentIntent creation failure: no order', async () => {
    const stripe = stripeMock()
    stripe.paymentIntents.create.mockRejectedValue(new Error('stripe down'))
    serviceMock()

    expect(await buy()).toEqual({ success: false, error: 'Could not start payment. Please try again.' })
    expect(createServiceRoleClient).not.toHaveBeenCalled()
  })

  it('order insert failure: the orphaned PaymentIntent is cancelled, not charged', async () => {
    const stripe = stripeMock()
    serviceMock({ data: null, error: { message: 'insert failed' } })

    expect(await buy()).toEqual({ success: false, error: 'Could not start your order. Please try again.' })
    expect(stripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1')
  })

  it('the order is always for ctx.user (never a client-supplied buyer)', async () => {
    const stripe = stripeMock()
    const { insert } = serviceMock()

    await buy({}, 'buyer-7')

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ buyer_id: 'buyer-7' }))
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ buyerId: 'buyer-7' }) }),
      expect.anything()
    )
  })
})
