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

// Feeds Next.js's own error.tsx route-segment boundary convention, same
// pattern as LiveViewerErrorState/ListingsErrorState — pure
// presentation, no data fetching, no domain logic. Covers only the
// page-load failure case (the initial server-side fetches in
// present/page.tsx throwing); broadcast/grading-in-progress failures are
// separate, already-correct code paths inside SupplierLiveWorkspace
// itself, unrelated to this boundary.
export function SupplierLiveWorkspaceErrorState({ onRetry }: SupplierLiveWorkspaceErrorStateProps) {
  return (
    <EmptyState
      icon={<AlertIcon />}
      title="Couldn't load the live workspace"
      description="Something went wrong reaching VintAI. Your connection and account are fine — this is a temporary loading problem."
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
