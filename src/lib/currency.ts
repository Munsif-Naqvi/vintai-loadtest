// GBP is VintAI's single canonical marketplace currency (2026-08-24
// USD -> GBP migration). This is deliberately NOT a multi-currency
// abstraction — no currency parameter threaded through these functions,
// no per-listing/per-order currency field. If multi-currency support is
// ever built, this file is the one place that would need to grow a
// currency parameter; every call site already goes through here rather
// than formatting/converting inline, so that future change stays
// contained to this file.

// Stripe's exact expected lowercase currency code for API calls
// (paymentIntents.create's `currency` field) — used directly, not
// re-derived from CURRENCY_DISPLAY_CODE below.
export const STRIPE_CURRENCY = 'gbp'

// ISO 4217 code, for anywhere an uppercase display/lookup code is
// needed (e.g. Intl.NumberFormat's `currency` option below).
export const CURRENCY_DISPLAY_CODE = 'GBP'

// Locale-correct GBP formatting via Intl.NumberFormat rather than
// manual string concatenation (`'£' + amount.toFixed(2)`) — handles
// thousands separators, negative-amount conventions, and the £ symbol
// placement correctly, none of which a hand-rolled string would get
// right for free. Every price display in the app should call this
// rather than formatting its own string.
const formatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: CURRENCY_DISPLAY_CODE,
})

export function formatPrice(amount: number): string {
  return formatter.format(amount)
}

// Converts a GBP amount (pounds, e.g. 12.50) into Stripe's expected
// smallest-currency-unit integer (pence, e.g. 1250) — centralizes the
// * 100 + rounding logic that previously lived inline in
// initiate-purchase.ts. GBP's smallest unit is pence, 100 to the pound,
// the same ratio USD's cents had to the dollar — so this conversion
// itself didn't need to change during the migration, only where it
// lives and what currency it's labeled as.
export function toStripeAmount(amountInPounds: number): number {
  return Math.round(amountInPounds * 100)
}