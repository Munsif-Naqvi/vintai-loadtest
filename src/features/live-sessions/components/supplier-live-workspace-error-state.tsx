import { EmptyState } from "@/components/ui/empty-state"

interface SupplierLiveWorkspaceErrorStateProps {
  onRetry: () => void
}

function AlertIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8.5" />
      <path d="M11 7v5M11 15h.01" />
    </svg>
  )
}

// error.tsx boundary for page-load failures only; broadcast and grading
// errors are handled inside SupplierLiveWorkspace.
export function SupplierLiveWorkspaceErrorState({ onRetry }: SupplierLiveWorkspaceErrorStateProps) {
  return (
    <EmptyState
      icon={<AlertIcon />}
      title="Couldn't load the live workspace"
      description="Something went wrong reaching VintAI. Your connection and account are fine. This is a temporary loading problem."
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
