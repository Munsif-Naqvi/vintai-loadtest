'use client'

import { EmptyState } from '@/components/ui/empty-state'

function AlertIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 3l9 16H2L11 3z" />
      <path d="M11 9v4" />
      <path d="M11 16.5h.01" />
    </svg>
  )
}

// Next.js's own error.tsx route-segment boundary convention, same
// pattern as the other route-level error boundaries (Stage 2-5). No
// existing feature owns "the dashboard" specifically, so this is built
// directly with the shared EmptyState primitive rather than a new
// feature-owned wrapper for one call site.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <EmptyState
      icon={<AlertIcon />}
      title="Something went wrong loading your dashboard"
      description="This is on our end, not yours — please try again."
      action={
        <button
          type="button"
          onClick={reset}
          className="bg-primary text-primary-foreground mt-1 rounded-lg px-4 py-2 text-sm font-semibold"
        >
          Try again
        </button>
      }
    />
  )
}
