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

let cachedClient: Stripe | null = null

export function getStripeClient(): Stripe {
  if (!cachedClient) {
    cachedClient = new Stripe(getStripeSecretKey())
  }
  return cachedClient
}