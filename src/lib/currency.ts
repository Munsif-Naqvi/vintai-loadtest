// GBP is the single marketplace currency. Deliberately not multi-currency;
// all formatting and conversion goes through this file.

// Stripe's lowercase code for API calls.
export const STRIPE_CURRENCY = 'gbp'

// ISO 4217 code for display (e.g. Intl.NumberFormat).
export const CURRENCY_DISPLAY_CODE = 'GBP'

// Use this for every price display rather than building strings by hand.
const formatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: CURRENCY_DISPLAY_CODE,
})

export function formatPrice(amount: number): string {
  return formatter.format(amount)
}

// Pounds (12.50) to Stripe's smallest unit, pence (1250).
export function toStripeAmount(amountInPounds: number): number {
  return Math.round(amountInPounds * 100)
}