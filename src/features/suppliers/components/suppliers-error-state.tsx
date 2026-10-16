import { EmptyState } from "@/components/ui/empty-state"

interface SuppliersErrorStateProps {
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

// error.tsx boundary for /suppliers and /suppliers/[id].
export function SuppliersErrorState({ onRetry }: SuppliersErrorStateProps) {
  return (
    <EmptyState
      icon={<AlertIcon />}
      title="Something went wrong loading suppliers"
      description="This is on our end, not yours. Please try again."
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
