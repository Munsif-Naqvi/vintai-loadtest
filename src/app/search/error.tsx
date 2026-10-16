'use client'

import { ListingsErrorState } from '@/features/listings/components/listing-error-state'

// Unexpected render failures. Database errors from the search itself are
// handled in the page as a recoverable "search unavailable" state.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ListingsErrorState onRetry={reset} />
}
