'use client'

import { CheckoutErrorState } from '@/features/orders/components/checkout-error-state'

// Next.js's own error.tsx route-segment boundary convention, same
// pattern as OrdersErrorState/ListingsErrorState (Stage 2/3). Must be a
// Client Component per Next.js's own requirement. All real presentation
// lives in CheckoutErrorState; this file only wires the reset callback.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4">
      <CheckoutErrorState onRetry={reset} />
    </main>
  )
}
