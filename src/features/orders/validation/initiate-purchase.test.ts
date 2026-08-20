import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/features/listings/queries/get-published-listing-by-id', () => ({ getPublishedListingById: vi.fn() }))
vi.mock('@/lib/stripe/client', () => ({ getStripeClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getStripeClient } from '@/lib/stripe/client'
import { initiatePurchase } from '../actions/initiate-purchase'

const RESELLER = { id: 'buyer-1', role: 'reseller', supplier_verification_status: 'NotApplied' }
const LISTING = { id: 'listing-1', title: 'Denim Bale', price: 250.0, available_quantity: 10 }

const VALID_SHIPPING = {
  recipientName: 'Jane Reseller',
  phone: '555-1234',
  address: '123 Main St',
  city: 'Karachi',
  state: 'Sindh',
  postalCode: '75500',
  country: 'Pakistan',
}

function makeSupabase() {
  return { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'buyer-1' } } }) } }
}

function makeStripe() {
  return {
    paymentIntents: {
      create: vi.fn().mockResolvedValue({ id: 'pi_123', client_secret: 'pi_123_secret' }),
      cancel: vi.fn().mockResolvedValue({}),
    },
  }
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
})

describe('initiatePurchase — shipping validation', () => {
  it('rejects with a missing recipient name, before ever calling Stripe', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)

    const result = await initiatePurchase('listing-1', 1, { ...VALID_SHIPPING, recipientName: '' })

    expect(result.success).toBe(false)
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled()
  })

  it('rejects with a missing address', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)

    const result = await initiatePurchase('listing-1', 1, { ...VALID_SHIPPING, address: '' })

    expect(result.success).toBe(false)
  })

  it('accepts valid shipping with state/postalCode omitted (nullable)', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(getStripeClient).mockReturnValue(makeStripe() as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)

    const result = await initiatePurchase('listing-1', 1, {
      ...VALID_SHIPPING,
      state: null,
      postalCode: null,
    })

    expect(result.success).toBe(true)
  })
})

describe('initiatePurchase — shipping is snapshotted onto the order exactly as submitted', () => {
  it('the validated shipping fields are included in the order insert', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(getStripeClient).mockReturnValue(makeStripe() as any)
    const serviceClient = makeServiceClient()
    vi.mocked(createServiceRoleClient).mockReturnValue(serviceClient as any)

    await initiatePurchase('listing-1', 1, VALID_SHIPPING)

    const insertPayload = serviceClient._insert.mock.calls[0][0]
    expect(insertPayload).toMatchObject({
      recipient_name: 'Jane Reseller',
      phone: '555-1234',
      address: '123 Main St',
      city: 'Karachi',
      state: 'Sindh',
      postal_code: '75500',
      country: 'Pakistan',
    })
  })
})

describe('initiatePurchase — F1 regression check (unaffected by shipping addition)', () => {
  it('still computes the authoritative amount from DB price × quantity, unrelated to shipping', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)

    await initiatePurchase('listing-1', 3, VALID_SHIPPING)

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 75000, currency: 'usd', capture_method: 'manual' }),
      expect.anything()
    )
  })

  it('still rejects a non-reseller before ever validating shipping or calling Stripe', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue({ id: 's1', role: 'supplier' } as any)
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)

    const result = await initiatePurchase('listing-1', 1, VALID_SHIPPING)

    expect(result.success).toBe(false)
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled()
  })
})