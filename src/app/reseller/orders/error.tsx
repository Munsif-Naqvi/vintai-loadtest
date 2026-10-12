'use client'

import { OrdersErrorState } from '@/features/orders/components/orders-error-state'

// Also covers the nested [orderId] route.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <OrdersErrorState onRetry={reset} />
}