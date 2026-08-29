'use client'

import { ListingsErrorState } from '@/features/listings/components/listing-error-state'

// Refinement 9 (2026-08-28): moved verbatim from the (marketplace) route
// group's own error.tsx, along with the full-catalogue page itself (see
// /listings/page.tsx's own comment) — unchanged.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ListingsErrorState onRetry={reset} />
}
