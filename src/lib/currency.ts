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
// Bale price spread across its pieces (e.g. £420 / 40 = "£10.50"). Display
// only: nothing is ever charged per piece.
export function formatPricePerPiece(balePrice: number, piecesPerBale: number): string | null {
  if (!Number.isFinite(piecesPerBale) || piecesPerBale <= 0) return null
  return formatter.format(balePrice / piecesPerBale)
}
