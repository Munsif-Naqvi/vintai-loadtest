'use client'

import { HomeErrorState } from '@/features/listings/components/home-error-state'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <HomeErrorState onRetry={reset} />
}
