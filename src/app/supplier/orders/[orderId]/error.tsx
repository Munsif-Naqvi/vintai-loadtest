'use client'

import { OrdersErrorState } from '@/features/orders/components/orders-error-state'

// Next.js's own error.tsx route-segment boundary convention, reusing
// OrdersErrorState as-is (see /supplier/orders/error.tsx — same
// reasoning). Must be a Client Component per Next.js's own requirement.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <OrdersErrorState onRetry={reset} />
}

