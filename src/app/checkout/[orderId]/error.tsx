'use client'

import { CheckoutErrorState } from '@/features/orders/components/checkout-error-state'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <CheckoutErrorState onRetry={reset} />
}
