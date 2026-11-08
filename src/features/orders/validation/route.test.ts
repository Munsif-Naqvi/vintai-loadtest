import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/stripe/client', () => ({ getStripeClient: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))

import { getStripeClient } from '@/lib/stripe/client'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { POST } from '@/app/api/stripe/webhook/route'

function makeRequest(body: string, signature: string | null = 'valid-sig'): any {
  return {
    headers: { get: (name: string) => (name === 'stripe-signature' ? signature : null) },
    text: async () => body,
  }
}

function makeStripe(options: {
  event?: unknown
  captureImpl?: () => Promise<unknown>
  cancelImpl?: () => Promise<unknown>
  retrieveImpl?: () => Promise<unknown>
} = {}) {
  return {
    webhooks: { constructEvent: vi.fn().mockReturnValue(options.event ?? { type: 'unhandled.event' }) },
    paymentIntents: {
      capture: options.captureImpl ?? vi.fn().mockResolvedValue({}),
      cancel: options.cancelImpl ?? vi.fn().mockResolvedValue({}),
      retrieve: options.retrieveImpl ?? vi.fn().mockResolvedValue({ status: 'succeeded' }),
    },
  }
}

function makeSupabaseWithRpcs(rpcResults: Record<string, { data: unknown; error: unknown }>) {
  const rpc = vi.fn((fn: string, _args: unknown) => {
    const result = rpcResults[fn]
    return Promise.resolve(result ?? { data: null, error: null })
  })
  return { rpc }
}

beforeEach(() => {
  vi.mocked(getStripeClient).mockReset()
  vi.mocked(createServiceRoleClient).mockReset()
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test'
})

describe('Concern 1 — never delete failed purchase attempts', () => {
  it('an insufficient_inventory outcome cancels the PaymentIntent and does NOT call any delete-equivalent RPC — the RPC itself is responsible for preserving the row', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.amount_capturable_updated', data: { object: { id: 'pi_lost_race' } } },
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: {
        data: [{ order_id: 'order-1', outcome: 'insufficient_inventory' }],
        error: null,
      },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(stripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_lost_race')
    // The application layer never issues a delete — that would defeat
    // the whole point of this fix. The RPC itself (verified separately
    // via the migration's own logic/comments) is what preserves the
    // row; this test confirms the webhook handler doesn't do anything
    // that assumes or requires deletion.
    expect(supabase.rpc).toHaveBeenCalledTimes(1)
    expect(supabase.rpc).toHaveBeenCalledWith('claim_inventory_for_payment_intent', {
      p_stripe_payment_intent_id: 'pi_lost_race',
    })
  })
})

describe('Concern 2 — capture confirmation must not guess on error', () => {
  it('successful capture confirms Paid via confirm_order_paid (not marked Paid before this point)', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.amount_capturable_updated', data: { object: { id: 'pi_1' } } },
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: { data: [{ order_id: 'order-1', outcome: 'claimed' }], error: null },
      confirm_order_paid: { data: [{ order_id: 'order-1', outcome: 'confirmed' }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(stripe.paymentIntents.capture).toHaveBeenCalledWith(
      'pi_1',
      {},
      { idempotencyKey: 'capture_pi_1' }
    )
    expect(supabase.rpc).toHaveBeenCalledWith('confirm_order_paid', {
      p_stripe_payment_intent_id: 'pi_1',
    })
    expect(stripe.paymentIntents.retrieve).not.toHaveBeenCalled()
    expect(stripe.paymentIntents.cancel).not.toHaveBeenCalled()
  })

  it('capture() throws, but retrieve() confirms it actually succeeded — confirms Paid, does NOT release inventory', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.amount_capturable_updated', data: { object: { id: 'pi_ambiguous_but_ok' } } },
      captureImpl: vi.fn().mockRejectedValue(new Error('network timeout')),
      retrieveImpl: vi.fn().mockResolvedValue({ status: 'succeeded' }),
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: { data: [{ order_id: 'order-1', outcome: 'claimed' }], error: null },
      confirm_order_paid: { data: [{ order_id: 'order-1', outcome: 'confirmed' }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(stripe.paymentIntents.retrieve).toHaveBeenCalledWith('pi_ambiguous_but_ok')
    expect(supabase.rpc).toHaveBeenCalledWith('confirm_order_paid', {
      p_stripe_payment_intent_id: 'pi_ambiguous_but_ok',
    })
    expect(supabase.rpc).not.toHaveBeenCalledWith(
      'release_inventory_and_fail_order',
      expect.anything()
    )
  })

  it('capture() throws, retrieve() confirms it definitively did NOT succeed (canceled) — releases inventory and fails the order', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.amount_capturable_updated', data: { object: { id: 'pi_genuinely_failed' } } },
      captureImpl: vi.fn().mockRejectedValue(new Error('card error')),
      retrieveImpl: vi.fn().mockResolvedValue({ status: 'canceled' }),
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: { data: [{ order_id: 'order-1', outcome: 'claimed' }], error: null },
      release_inventory_and_fail_order: { data: [{ order_id: 'order-1', released: true }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(supabase.rpc).toHaveBeenCalledWith('release_inventory_and_fail_order', {
      p_stripe_payment_intent_id: 'pi_genuinely_failed',
    })
    expect(supabase.rpc).not.toHaveBeenCalledWith('confirm_order_paid', expect.anything())
  })

  it('capture() throws, retrieve() returns a genuinely ambiguous status — takes NO destructive action either direction, and answers 500 so Stripe redelivers', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.amount_capturable_updated', data: { object: { id: 'pi_still_unclear' } } },
      captureImpl: vi.fn().mockRejectedValue(new Error('timeout')),
      retrieveImpl: vi.fn().mockResolvedValue({ status: 'requires_capture' }),
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: { data: [{ order_id: 'order-1', outcome: 'claimed' }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await POST(makeRequest('{}'))

    // Unsettled: Stripe redelivers, and the redelivery is safe because the
    // claim then returns 'already_claimed' (see the recovery tests below).
    expect(response.status).toBe(500)
    // Neither confirm nor release is ever called for a genuinely
    // ambiguous outcome — this is the whole point of Concern 2.
    expect(supabase.rpc).not.toHaveBeenCalledWith('confirm_order_paid', expect.anything())
    expect(supabase.rpc).not.toHaveBeenCalledWith(
      'release_inventory_and_fail_order',
      expect.anything()
    )
    expect(
      consoleSpy.mock.calls.some((call: [unknown, ...unknown[]]) =>
        String(call[0]).includes('Ambiguous PaymentIntent state')
      )
    ).toBe(true)
    consoleSpy.mockRestore()
  })

  it('capture() throws AND the subsequent retrieve() also throws — takes no action, logs loudly, does not crash, answers 500 so Stripe redelivers', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.amount_capturable_updated', data: { object: { id: 'pi_double_unknown' } } },
      captureImpl: vi.fn().mockRejectedValue(new Error('timeout')),
      retrieveImpl: vi.fn().mockRejectedValue(new Error('Stripe API unreachable')),
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: { data: [{ order_id: 'order-1', outcome: 'claimed' }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(500)
    expect(supabase.rpc).not.toHaveBeenCalledWith('confirm_order_paid', expect.anything())
    expect(supabase.rpc).not.toHaveBeenCalledWith(
      'release_inventory_and_fail_order',
      expect.anything()
    )
    consoleSpy.mockRestore()
  })

  it('idempotency: the capture call uses a deterministic key derived from the PaymentIntent id, so a retried call is recognized by Stripe as the same request', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.amount_capturable_updated', data: { object: { id: 'pi_retry_test' } } },
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: { data: [{ order_id: 'order-1', outcome: 'claimed' }], error: null },
      confirm_order_paid: { data: [{ order_id: 'order-1', outcome: 'confirmed' }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    await POST(makeRequest('{}'))
    await POST(makeRequest('{}'))

    const keys = stripe.paymentIntents.capture.mock.calls.map((call: any[]) => call[2].idempotencyKey)
    expect(keys[0]).toBe(keys[1])
  })
})

describe('Concern 3 — authorization expiration (payment_intent.canceled)', () => {
  it('marks a stale Pending order Payment Failed when the authorization expires/cancels on Stripe\'s side', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.canceled', data: { object: { id: 'pi_expired' } } },
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      mark_order_payment_failed: { data: [{ order_id: 'order-1', updated: true }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(supabase.rpc).toHaveBeenCalledWith('mark_order_payment_failed', {
      p_stripe_payment_intent_id: 'pi_expired',
    })
    expect(supabase.rpc).not.toHaveBeenCalledWith('release_inventory_and_fail_order', expect.anything())
  })

  it('releases inventory when the cancelled PaymentIntent belongs to a Pending order that already claimed it (mark_order_payment_failed skips claimed orders)', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.canceled', data: { object: { id: 'pi_claimed' } } },
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      mark_order_payment_failed: { data: [{ order_id: null, updated: false }], error: null },
      release_inventory_and_fail_order: { data: [{ order_id: 'order-1', released: true }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(supabase.rpc).toHaveBeenCalledWith('release_inventory_and_fail_order', {
      p_stripe_payment_intent_id: 'pi_claimed',
    })
    expect(stripe.paymentIntents.capture).not.toHaveBeenCalled()
  })

  it('returns 500 (so Stripe redelivers) when releasing a claimed order fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const stripe = makeStripe({
      event: { type: 'payment_intent.canceled', data: { object: { id: 'pi_claimed' } } },
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      mark_order_payment_failed: { data: [{ order_id: null, updated: false }], error: null },
      release_inventory_and_fail_order: { data: null, error: { message: 'db down' } },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(500)
    errorSpy.mockRestore()
  })

  it('is a safe no-op when this event is really just an echo of our own explicit cancel() after a lost race (order already Payment Failed)', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.canceled', data: { object: { id: 'pi_already_resolved' } } },
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    // mark_order_payment_failed's own `and status = 'Pending'` guard
    // means it finds no matching row and returns updated: false — this
    // test just confirms the handler doesn't error or behave specially
    // for that case.
    const supabase = makeSupabaseWithRpcs({
      mark_order_payment_failed: { data: [{ order_id: null, updated: false }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
  })
})

describe('Idempotency — duplicate webhook delivery', () => {
  it('already_paid outcome on a retried amount_capturable_updated: no capture, no confirm, no destructive action', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.amount_capturable_updated', data: { object: { id: 'pi_1' } } },
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: {
        data: [{ order_id: 'order-1', outcome: 'already_paid' }],
        error: null,
      },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(stripe.paymentIntents.capture).not.toHaveBeenCalled()
    expect(stripe.paymentIntents.cancel).not.toHaveBeenCalled()
  })

  it('not_pending outcome (already resolved from a prior delivery): no action taken', async () => {
    const stripe = makeStripe({
      event: { type: 'payment_intent.amount_capturable_updated', data: { object: { id: 'pi_1' } } },
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: {
        data: [{ order_id: 'order-1', outcome: 'not_pending' }],
        error: null,
      },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(stripe.paymentIntents.capture).not.toHaveBeenCalled()
    expect(stripe.paymentIntents.cancel).not.toHaveBeenCalled()
  })
})

describe('Decline then successful retry on the same PaymentIntent', () => {
  function capturableEvent(id: string) {
    return { type: 'payment_intent.amount_capturable_updated', data: { object: { id } } }
  }

  function notPendingSupabase() {
    return makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: {
        data: [{ order_id: 'order-1', outcome: 'not_pending' }],
        error: null,
      },
    })
  }

  it('a decline (payment_intent.payment_failed) marks the order Payment Failed, then the retry\'s authorization is cancelled, not captured', async () => {
    // Delivery 1: the declined attempt.
    const declineStripe = makeStripe({
      event: { type: 'payment_intent.payment_failed', data: { object: { id: 'pi_retry' } } },
    })
    vi.mocked(getStripeClient).mockReturnValue(declineStripe as any)
    const declineSupabase = makeSupabaseWithRpcs({
      mark_order_payment_failed: { data: [{ order_id: 'order-1', updated: true }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(declineSupabase as any)

    expect((await POST(makeRequest('{}'))).status).toBe(200)
    expect(declineSupabase.rpc).toHaveBeenCalledWith('mark_order_payment_failed', {
      p_stripe_payment_intent_id: 'pi_retry',
    })

    // Delivery 2: the retry with a good card authorizes the same
    // PaymentIntent, but the order is already terminal.
    const retryStripe = makeStripe({
      event: capturableEvent('pi_retry'),
      retrieveImpl: vi.fn().mockResolvedValue({ status: 'requires_capture' }),
    })
    vi.mocked(getStripeClient).mockReturnValue(retryStripe as any)
    const retrySupabase = notPendingSupabase()
    vi.mocked(createServiceRoleClient).mockReturnValue(retrySupabase as any)

    expect((await POST(makeRequest('{}'))).status).toBe(200)
    expect(retryStripe.paymentIntents.capture).not.toHaveBeenCalled()
    expect(retryStripe.paymentIntents.cancel).toHaveBeenCalledWith(
      'pi_retry',
      {},
      { idempotencyKey: 'cancel_failed_order_pi_retry' }
    )
    // The order is not revived or otherwise touched.
    expect(retrySupabase.rpc).toHaveBeenCalledTimes(1)
  })

  it('a failing cancel is logged and still acknowledged (best-effort; the hold expires on its own)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const stripe = makeStripe({
      event: capturableEvent('pi_retry'),
      retrieveImpl: vi.fn().mockResolvedValue({ status: 'requires_capture' }),
      cancelImpl: vi.fn().mockRejectedValue(new Error('stripe down')),
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(notPendingSupabase() as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(stripe.paymentIntents.capture).not.toHaveBeenCalled()
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Cancel failed for PaymentIntent pi_retry'),
      expect.any(Error)
    )
    errorSpy.mockRestore()
  })

  it('does not cancel when the PaymentIntent cannot be retrieved — logs for a manual check', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const stripe = makeStripe({
      event: capturableEvent('pi_retry'),
      retrieveImpl: vi.fn().mockRejectedValue(new Error('timeout')),
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(notPendingSupabase() as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(stripe.paymentIntents.cancel).not.toHaveBeenCalled()
    expect(stripe.paymentIntents.capture).not.toHaveBeenCalled()
    expect(errorSpy).toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  it.each(['canceled', 'succeeded'])(
    'does nothing when the PaymentIntent is already %s (duplicate delivery after cancel or capture)',
    async (status) => {
      const stripe = makeStripe({
        event: capturableEvent('pi_retry'),
        retrieveImpl: vi.fn().mockResolvedValue({ status }),
      })
      vi.mocked(getStripeClient).mockReturnValue(stripe as any)
      vi.mocked(createServiceRoleClient).mockReturnValue(notPendingSupabase() as any)

      const response = await POST(makeRequest('{}'))

      expect(response.status).toBe(200)
      expect(stripe.paymentIntents.cancel).not.toHaveBeenCalled()
      expect(stripe.paymentIntents.capture).not.toHaveBeenCalled()
    }
  )
})

// In-memory model of the order-payment RPCs for following a sequence of
// deliveries through the route: the same rules as the SQL functions (claim
// once per order, confirm only Pending, release only a claimed Pending
// order). The SQL itself is verified against a real database by
// supabase/verification/inventory_claim_idempotency.sql.
function makeOrderDb(options: { stock: number; quantity?: number; confirmError?: () => boolean }) {
  const quantity = options.quantity ?? 1
  const state = { stock: options.stock, status: 'Pending', claimed: false }
  const rpc = vi.fn((fn: string, _args: unknown) => {
    if (fn === 'claim_inventory_for_payment_intent') {
      let outcome: string
      if (state.status === 'Paid') outcome = 'already_paid'
      else if (state.status !== 'Pending') outcome = 'not_pending'
      else if (state.claimed) outcome = 'already_claimed'
      else if (state.stock < quantity) {
        state.status = 'Payment Failed'
        outcome = 'insufficient_inventory'
      } else {
        state.stock -= quantity
        state.claimed = true
        outcome = 'claimed'
      }
      return Promise.resolve({ data: [{ order_id: 'order-1', outcome }], error: null })
    }
    if (fn === 'confirm_order_paid') {
      if (options.confirmError?.()) return Promise.resolve({ data: null, error: { message: 'db unavailable' } })
      const outcome = state.status === 'Pending' ? 'confirmed' : state.status === 'Paid' ? 'already_paid' : 'invalid_state'
      if (outcome === 'confirmed') state.status = 'Paid'
      return Promise.resolve({ data: [{ order_id: 'order-1', outcome }], error: null })
    }
    if (fn === 'release_inventory_and_fail_order') {
      const released = state.status === 'Pending' && state.claimed
      if (released) {
        state.stock += quantity
        state.status = 'Payment Failed'
      }
      return Promise.resolve({ data: [{ order_id: released ? 'order-1' : null, released }], error: null })
    }
    return Promise.resolve({ data: null, error: null })
  })
  return { state, client: { rpc } }
}

// A stateful Stripe PaymentIntent: capture only from requires_capture, and a
// repeated idempotency key replays the first successful result.
function makeStatefulStripe(initialStatus: string, event: unknown) {
  const pi = { status: initialStatus }
  const seenKeys = new Set<string>()
  let failNextCapture: Error | null = null
  let loseNextCaptureResponse = false
  const capture = vi.fn(async (_id: string, _params: unknown, opts: { idempotencyKey: string }) => {
    if (failNextCapture) {
      const err = failNextCapture
      failNextCapture = null
      throw err
    }
    if (seenKeys.has(opts.idempotencyKey) && pi.status === 'succeeded') return { status: 'succeeded' }
    if (pi.status !== 'requires_capture') throw new Error(`cannot capture a ${pi.status} PaymentIntent`)
    pi.status = 'succeeded'
    seenKeys.add(opts.idempotencyKey)
    if (loseNextCaptureResponse) {
      loseNextCaptureResponse = false
      throw new Error('socket hang up (Stripe captured; the response was lost)')
    }
    return { status: 'succeeded' }
  })
  const stripe = {
    webhooks: { constructEvent: vi.fn().mockReturnValue(event) },
    paymentIntents: {
      capture,
      cancel: vi.fn().mockResolvedValue({}),
      retrieve: vi.fn(async () => ({ status: pi.status })),
    },
  }
  return {
    pi,
    stripe,
    timeoutNextCapture: () => (failNextCapture = new Error('network timeout')),
    loseNextCaptureResponse: () => (loseNextCaptureResponse = true),
  }
}

const AUTHORIZED = { type: 'payment_intent.amount_capturable_updated', data: { object: { id: 'pi_dup' } } }

describe('Duplicate deliveries and capture recovery (already_claimed)', () => {
  it('duplicate amount_capturable_updated: the second delivery claims nothing and captures nothing', async () => {
    const { stripe } = makeStatefulStripe('requires_capture', AUTHORIZED)
    const db = makeOrderDb({ stock: 10 })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(db.client as any)

    expect((await POST(makeRequest('{}'))).status).toBe(200)
    expect((await POST(makeRequest('{}'))).status).toBe(200)

    expect(db.state).toEqual({ stock: 9, status: 'Paid', claimed: true })
    expect(stripe.paymentIntents.capture).toHaveBeenCalledTimes(1)
  })

  it('already_claimed + requires_capture: captures with the original idempotency key, then confirms', async () => {
    const stripe = makeStripe({ event: AUTHORIZED, retrieveImpl: vi.fn().mockResolvedValue({ status: 'requires_capture' }) })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: { data: [{ order_id: 'order-1', outcome: 'already_claimed' }], error: null },
      confirm_order_paid: { data: [{ order_id: 'order-1', outcome: 'confirmed' }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(stripe.paymentIntents.capture).toHaveBeenCalledWith('pi_dup', {}, { idempotencyKey: 'capture_pi_dup' })
    expect(supabase.rpc).toHaveBeenCalledWith('confirm_order_paid', { p_stripe_payment_intent_id: 'pi_dup' })
    expect(supabase.rpc).not.toHaveBeenCalledWith('release_inventory_and_fail_order', expect.anything())
  })

  it('already_claimed + succeeded: confirms without calling capture again', async () => {
    const stripe = makeStripe({ event: AUTHORIZED, retrieveImpl: vi.fn().mockResolvedValue({ status: 'succeeded' }) })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: { data: [{ order_id: 'order-1', outcome: 'already_claimed' }], error: null },
      confirm_order_paid: { data: [{ order_id: 'order-1', outcome: 'confirmed' }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(stripe.paymentIntents.capture).not.toHaveBeenCalled()
    expect(supabase.rpc).toHaveBeenCalledWith('confirm_order_paid', { p_stripe_payment_intent_id: 'pi_dup' })
  })

  it('already_claimed + canceled: releases the stock and fails the order, never captures or confirms', async () => {
    const stripe = makeStripe({ event: AUTHORIZED, retrieveImpl: vi.fn().mockResolvedValue({ status: 'canceled' }) })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: { data: [{ order_id: 'order-1', outcome: 'already_claimed' }], error: null },
      release_inventory_and_fail_order: { data: [{ order_id: 'order-1', released: true }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(supabase.rpc).toHaveBeenCalledWith('release_inventory_and_fail_order', { p_stripe_payment_intent_id: 'pi_dup' })
    expect(stripe.paymentIntents.capture).not.toHaveBeenCalled()
    expect(supabase.rpc).not.toHaveBeenCalledWith('confirm_order_paid', expect.anything())
  })

  it.each([
    ['retrieve fails', vi.fn().mockRejectedValue(new Error('Stripe unreachable'))],
    ['the PaymentIntent is processing', vi.fn().mockResolvedValue({ status: 'processing' })],
  ])('already_claimed and %s: no capture, confirm or release; 500 so Stripe redelivers', async (_label, retrieveImpl) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const stripe = makeStripe({ event: AUTHORIZED, retrieveImpl })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: { data: [{ order_id: 'order-1', outcome: 'already_claimed' }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(500)
    expect(stripe.paymentIntents.capture).not.toHaveBeenCalled()
    expect(supabase.rpc).toHaveBeenCalledTimes(1)
  })

  it('capture timeout, then redelivery: stock claimed once, captured once with the same key, then Paid', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = makeStatefulStripe('requires_capture', AUTHORIZED)
    const db = makeOrderDb({ stock: 10 })
    vi.mocked(getStripeClient).mockReturnValue(s.stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(db.client as any)

    s.timeoutNextCapture()
    expect((await POST(makeRequest('{}'))).status).toBe(500)
    expect(db.state).toEqual({ stock: 9, status: 'Pending', claimed: true })

    expect((await POST(makeRequest('{}'))).status).toBe(200)
    expect(db.state).toEqual({ stock: 9, status: 'Paid', claimed: true })
    const keys = s.stripe.paymentIntents.capture.mock.calls.map((call: any[]) => call[2].idempotencyKey)
    expect(keys).toEqual(['capture_pi_dup', 'capture_pi_dup'])
    expect(s.pi.status).toBe('succeeded')
  })

  it('capture succeeds but the response is lost: the order is confirmed with no second deduction or capture', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = makeStatefulStripe('requires_capture', AUTHORIZED)
    const db = makeOrderDb({ stock: 10 })
    vi.mocked(getStripeClient).mockReturnValue(s.stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(db.client as any)

    s.loseNextCaptureResponse()
    expect((await POST(makeRequest('{}'))).status).toBe(200)
    expect(db.state).toEqual({ stock: 9, status: 'Paid', claimed: true })

    // A later redelivery is a no-op.
    expect((await POST(makeRequest('{}'))).status).toBe(200)
    expect(db.state).toEqual({ stock: 9, status: 'Paid', claimed: true })
    expect(s.stripe.paymentIntents.capture).toHaveBeenCalledTimes(1)
  })

  it('crash after capture, before confirm (confirm fails): 500, then redelivery confirms without capturing or claiming again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let failConfirm = true
    const s = makeStatefulStripe('requires_capture', AUTHORIZED)
    const db = makeOrderDb({ stock: 10, confirmError: () => failConfirm })
    vi.mocked(getStripeClient).mockReturnValue(s.stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(db.client as any)

    expect((await POST(makeRequest('{}'))).status).toBe(500)
    expect(db.state).toEqual({ stock: 9, status: 'Pending', claimed: true })
    expect(s.pi.status).toBe('succeeded')

    failConfirm = false
    expect((await POST(makeRequest('{}'))).status).toBe(200)
    expect(db.state).toEqual({ stock: 9, status: 'Paid', claimed: true })
    expect(s.stripe.paymentIntents.capture).toHaveBeenCalledTimes(1)
  })

  it('definitive capture failure (authorization canceled): stock released exactly once across redeliveries', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = makeStatefulStripe('requires_capture', AUTHORIZED)
    const db = makeOrderDb({ stock: 10 })
    vi.mocked(getStripeClient).mockReturnValue(s.stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(db.client as any)

    // First delivery claims, then the capture fails because the
    // authorization was canceled on Stripe's side.
    s.timeoutNextCapture()
    expect((await POST(makeRequest('{}'))).status).toBe(500)
    s.pi.status = 'canceled'

    expect((await POST(makeRequest('{}'))).status).toBe(200)
    expect(db.state).toEqual({ stock: 10, status: 'Payment Failed', claimed: true })

    expect((await POST(makeRequest('{}'))).status).toBe(200)
    expect(db.state.stock).toBe(10)
  })

  it('duplicate delivery after Paid: no capture, no claim, no error logged', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const stripe = makeStripe({ event: AUTHORIZED })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const supabase = makeSupabaseWithRpcs({
      claim_inventory_for_payment_intent: { data: [{ order_id: 'order-1', outcome: 'already_paid' }], error: null },
    })
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)
    consoleSpy.mockClear()

    const response = await POST(makeRequest('{}'))

    expect(response.status).toBe(200)
    expect(stripe.paymentIntents.capture).not.toHaveBeenCalled()
    expect(stripe.paymentIntents.retrieve).not.toHaveBeenCalled()
    expect(consoleSpy).not.toHaveBeenCalled()
    consoleSpy.mockRestore()
  })
})

describe('Signature verification (unchanged)', () => {
  it('rejects a request with no signature', async () => {
    vi.mocked(getStripeClient).mockReturnValue(makeStripe() as any)
    const response = await POST(makeRequest('{}', null))
    expect(response.status).toBe(400)
  })

  it('rejects an invalid signature', async () => {
    const stripe = makeStripe()
    stripe.webhooks.constructEvent = vi.fn(() => {
      throw new Error('bad sig')
    })
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    const response = await POST(makeRequest('{}', 'bad-sig'))
    expect(response.status).toBe(400)
  })
})