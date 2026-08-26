import { EmptyState } from "@/components/ui/empty-state"

interface OrdersErrorStateProps {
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

// Feeds Next.js's own error.tsx route-segment boundary convention
// (which requires a Client Component, since it must catch a rendering
// error) — this component itself is pure presentation, no domain
// knowledge, no data fetching. onRetry is exactly the `reset` callback
// error.tsx receives from Next.js, passed straight through.
export function OrdersErrorState({ onRetry }: OrdersErrorStateProps) {
  return (
    <EmptyState
      icon={<AlertIcon />}
      title="Something went wrong loading your orders"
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