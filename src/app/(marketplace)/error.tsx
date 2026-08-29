'use client'

import { HomeErrorState } from '@/features/listings/components/home-error-state'

// Refinement 9 (2026-08-28): reshaped for the homepage's own two-section
// preview (Live & Upcoming, then Listings) — see HomeErrorState's own
// comment. The prior "Something went wrong loading listings" copy moved,
// unchanged, to /listings/error.tsx along with the full-catalogue page.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <HomeErrorState onRetry={reset} />
}
