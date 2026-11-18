import { describe, it, expect, vi, beforeEach } from 'vitest'

// Stock shown on the cached browsing pages (listing pages, cards, "Out of
// Stock") must change the moment the webhook changes it.

vi.mock('@/lib/stripe/client', () => ({ getStripeClient: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))
const cache = vi.hoisted(() => ({ refreshPublicData: vi.fn() }))
vi.mock('@/lib/cache/public-cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/cache/public-cache')>()),
  refreshPublicData: cache.refreshPublicData,
}))

import { getStripeClient } from '@/lib/stripe/client'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { POST } from '@/app/api/stripe/webhook/route'

const request = { headers: { get: () => 'valid-sig' }, text: async () => '{}' } as never

function stripeFor(event: unknown, capture = vi.fn().mockResolvedValue({})) {
  return {
    webhooks: { constructEvent: vi.fn().mockReturnValue(event) },
    paymentIntents: {
      capture,
      cancel: vi.fn().mockResolvedValue({}),
      retrieve: vi.fn().mockResolvedValue({ status: 'canceled' }),
    },
    charges: { list: vi.fn().mockResolvedValue({ data: [] }) },
  }
}

function supabaseWith(results: Record<string, { data: unknown; error: unknown }>) {
  return { rpc: vi.fn(async (fn: string) => results[fn] ?? { data: null, error: null }) }
}

const authorized = { type: 'payment_intent.amount_capturable_updated', data: { object: { id: 'pi_1' } } }

beforeEach(() => {
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test'
  cache.refreshPublicData.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('Stripe webhook refreshes cached listing data when stock changes', () => {
  it('stock claimed for a payment: refreshes listings', async () => {
    vi.mocked(getStripeClient).mockReturnValue(stripeFor(authorized) as never)
    vi.mocked(createServiceRoleClient).mockReturnValue(
      supabaseWith({
        claim_inventory_for_payment_intent: { data: [{ order_id: 'o1', outcome: 'claimed' }], error: null },
        confirm_order_paid: { data: [{ order_id: 'o1', outcome: 'confirmed' }], error: null },
      }) as never
    )

    await POST(request)

    expect(cache.refreshPublicData).toHaveBeenCalledWith('public:listings')
  })

  it('lost the race for the last bale (no stock changed): no refresh', async () => {
    vi.mocked(getStripeClient).mockReturnValue(stripeFor(authorized) as never)
    vi.mocked(createServiceRoleClient).mockReturnValue(
      supabaseWith({
        claim_inventory_for_payment_intent: { data: [{ order_id: 'o1', outcome: 'insufficient_inventory' }], error: null },
      }) as never
    )

    await POST(request)

    expect(cache.refreshPublicData).not.toHaveBeenCalled()
  })

  it('a cancelled payment gives claimed stock back: refreshes listings', async () => {
    vi.mocked(getStripeClient).mockReturnValue(
      stripeFor({ type: 'payment_intent.canceled', data: { object: { id: 'pi_1' } } }) as never
    )
    vi.mocked(createServiceRoleClient).mockReturnValue(
      supabaseWith({
        mark_order_payment_failed: { data: [{ updated: false }], error: null },
        release_inventory_and_fail_order: { data: null, error: null },
      }) as never
    )

    await POST(request)

    expect(cache.refreshPublicData).toHaveBeenCalledWith('public:listings')
  })

  it('a failed stock release refreshes nothing (nothing changed) and Stripe retries', async () => {
    vi.mocked(getStripeClient).mockReturnValue(
      stripeFor({ type: 'payment_intent.canceled', data: { object: { id: 'pi_1' } } }) as never
    )
    vi.mocked(createServiceRoleClient).mockReturnValue(
      supabaseWith({
        mark_order_payment_failed: { data: [{ updated: false }], error: null },
        release_inventory_and_fail_order: { data: null, error: { message: 'db down' } },
      }) as never
    )

    const response = await POST(request)

    expect(response.status).toBe(500)
    // The release really was attempted (not an early exit), and failed.
    expect(vi.mocked(createServiceRoleClient).mock.results.at(-1)?.value.rpc).toHaveBeenCalledWith(
      'release_inventory_and_fail_order',
      { p_stripe_payment_intent_id: 'pi_1' }
    )
    expect(cache.refreshPublicData).not.toHaveBeenCalled()
  })
})
