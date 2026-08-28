'use client'

import { ListingDetailErrorState } from '@/features/listings/components/listing-detail-error-state'

// Next.js's own error.tsx route-segment boundary convention, same
// pattern as (marketplace)/error.tsx. Must be a Client Component per
// Next.js's own requirement.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ListingDetailErrorState onRetry={reset} />
}
