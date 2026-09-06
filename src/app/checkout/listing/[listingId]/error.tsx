'use client'

import { CheckoutErrorState } from '@/features/orders/components/checkout-error-state'

// Next.js's own error.tsx route-segment boundary convention, same
// pattern as OrdersErrorState/ListingsErrorState (Stage 2/3). Must be a
// Client Component per Next.js's own requirement. All real presentation
// lives in CheckoutErrorState; this file only wires the reset callback.
//
// No wrapping <main>/min-h-screen — checkout/layout.tsx's AppShell
// already provides that, same as every other AppShell-wrapped route's
// error boundary (e.g. reseller/orders/error.tsx).
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <CheckoutErrorState onRetry={reset} />
}
