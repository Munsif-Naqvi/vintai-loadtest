'use client'

import { ListingsErrorState } from '@/features/listings/components/listing-error-state'

// Next.js's own error.tsx route-segment boundary convention, reusing
// ListingsErrorState as-is (see /supplier/listings/error.tsx) — its
// copy is generic enough to also cover a single listing failing to
// load. Must be a Client Component per Next.js's own requirement.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ListingsErrorState onRetry={reset} />
}
