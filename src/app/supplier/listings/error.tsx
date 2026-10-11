'use client'

import { ListingsErrorState } from '@/features/listings/components/listing-error-state'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ListingsErrorState onRetry={reset} />
}
