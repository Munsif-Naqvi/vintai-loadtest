import Stripe from 'stripe'

// Server-only. STRIPE_SECRET_KEY must never be prefixed NEXT_PUBLIC_ and
// must never be imported by a Client Component — matches the existing
// rule for CLOUDFLARE_API_TOKEN and SUPABASE_SERVICE_ROLE_KEY in this
// project (see lib/cloudflare/stream.ts, lib/supabase/service-role.ts).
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