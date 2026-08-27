'use client'

import { OrdersErrorState } from '@/features/orders/components/orders-error-state'

// Next.js's own error.tsx route-segment boundary convention. Reuses
// OrdersErrorState as-is (built in Stage 2 for the reseller orders
// list) — its copy ("Something went wrong loading your orders") is
// generic enough to also cover the supplier's own order list, so no new
// wrapper component was created for this one call site. Must be a
// Client Component per Next.js's own requirement.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <OrdersErrorState onRetry={reset} />
}
