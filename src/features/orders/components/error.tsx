'use client'

import { OrdersErrorState } from '@/features/orders/components/orders-error-state'

// Next.js's own error.tsx route-segment boundary convention. Placed at
// the orders/ segment level, which naturally covers the nested
// [orderId] detail route too — a separate error.tsx there would be
// redundant. Must be a Client Component per Next.js's own requirement
// (it catches a rendering error, which can't happen in a Server
// Component boundary file). All real presentation lives in
// OrdersErrorState; this file only wires Next.js's reset callback
// through to it.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <OrdersErrorState onRetry={reset} />
}