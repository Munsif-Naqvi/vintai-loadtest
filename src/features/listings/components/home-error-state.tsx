import { EmptyState } from "@/components/ui/empty-state"

interface HomeErrorStateProps {
  onRetry: () => void
}

function AlertIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 3l9 16H2L11 3z" />
      <path d="M11 9v4" />
      <path d="M11 16.5h.01" />
    </svg>
  )
}

// Refinement 9 (2026-08-28): feeds Next.js's own error.tsx route-segment
// boundary convention, same pattern as every other *ErrorState in this
// codebase (e.g. ListingsErrorState, CheckoutErrorState) — pure
// presentation, no data fetching, no domain logic. A dedicated component
// rather than reusing ListingsErrorState directly: this page's copy
// covers both of its previews (live sessions and listings), not just
// listings, matching every other boundary's own convention of tailoring
// the message to the one route it covers.
export function HomeErrorState({ onRetry }: HomeErrorStateProps) {
  return (
    <EmptyState
      icon={<AlertIcon />}
      title="Something went wrong loading the homepage"
      description="This is on our end, not yours — please try again."
      action={
        <button
          type="button"
          onClick={onRetry}
          className="bg-primary text-primary-foreground mt-1 rounded-lg px-4 py-2 text-sm font-semibold"
        >
          Try again
        </button>
      }
    />
  )
}
