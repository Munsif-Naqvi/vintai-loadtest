import Stripe from 'stripe'

// Server-only. STRIPE_SECRET_KEY must never be NEXT_PUBLIC_ or imported
// by a Client Component.
function getStripeSecretKey(): string {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) {
    throw new Error('STRIPE_SECRET_KEY is not configured.')
  }
  return key
}

// STRIPE_API_BASE_URL exists only so a load-test build can point at the
// local mock in loadtest/mocks/ (e.g. http://127.0.0.1:12111). Leave it
// unset everywhere else.
function getStripeHostOverride(): Stripe.StripeConfig | undefined {
  const base = process.env.STRIPE_API_BASE_URL
  if (!base) {
    return undefined
  }
  const url = new URL(base)
  return {
    host: url.hostname,
    port: url.port || (url.protocol === 'http:' ? 80 : 443),
    protocol: url.protocol === 'http:' ? 'http' : 'https',
  }
}

let cachedClient: Stripe | null = null

export function getStripeClient(): Stripe {
  if (!cachedClient) {
    cachedClient = new Stripe(getStripeSecretKey(), getStripeHostOverride())
  }
  return cachedClient
}