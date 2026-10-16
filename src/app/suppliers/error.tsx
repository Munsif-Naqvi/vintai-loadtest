'use client'

import { SuppliersErrorState } from '@/features/suppliers/components/suppliers-error-state'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <SuppliersErrorState onRetry={reset} />
}
