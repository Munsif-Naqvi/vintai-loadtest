import { describe, expect, it, vi } from 'vitest'
import type { StripeError } from '@stripe/stripe-js'

vi.mock('../actions/get-order-status', () => ({ getOrderStatus: vi.fn() }))

import { isFailedPaymentAttempt } from './checkout-form'

describe('isFailedPaymentAttempt', () => {
  it('treats a card decline as a failed attempt (no retry on this PaymentIntent)', () => {
    const error = { type: 'card_error', code: 'card_declined' } as StripeError
    expect(isFailedPaymentAttempt(error)).toBe(true)
  })

  it('treats a non-card error that left a last_payment_error (e.g. failed 3DS) as a failed attempt', () => {
    const error = {
      type: 'invalid_request_error',
      code: 'payment_intent_authentication_failure',
      payment_intent: { last_payment_error: { type: 'card_error' } },
    } as unknown as StripeError
    expect(isFailedPaymentAttempt(error)).toBe(true)
  })

  it('leaves the form retryable for errors with no payment attempt', () => {
    expect(isFailedPaymentAttempt({ type: 'validation_error' } as StripeError)).toBe(false)
    expect(isFailedPaymentAttempt({ type: 'api_connection_error' } as StripeError)).toBe(false)
  })
})
