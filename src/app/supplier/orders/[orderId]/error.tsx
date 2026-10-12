'use client'

import { OrdersErrorState } from '@/features/orders/components/orders-error-state'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <OrdersErrorState onRetry={reset} />
}

