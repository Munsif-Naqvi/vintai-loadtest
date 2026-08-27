'use client'

import { ListingsErrorState } from '@/features/listings/components/listing-error-state'

// Next.js's own error.tsx route-segment boundary convention, same
// pattern used for the public marketplace (Stage 3) and reused here
// as-is — the copy is generic enough to cover both. Must be a Client
// Component per Next.js's own requirement.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ListingsErrorState onRetry={reset} />
}
