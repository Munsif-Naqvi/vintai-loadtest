'use client'

import { ListingDetailErrorState } from '@/features/listings/components/listing-detail-error-state'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ListingDetailErrorState onRetry={reset} />
}
