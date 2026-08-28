import { EmptyState } from "@/components/ui/empty-state"

interface SignUpErrorStateProps {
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

// Refinement 7 (2026-08-28): feeds Next.js's own error.tsx route-segment
// boundary convention, same pattern as every other *ErrorState in this
// codebase. Resetting remounts SignUpForm from scratch — back to the
// role-selection screen — which is an acceptable, honest recovery for a
// genuinely unexpected failure; it does not silently resubmit anything.
//
// Same distinction as SignInErrorState: this only ever catches an
// UNEXPECTED, uncaught exception (e.g. a network-level throw from
// supabase.auth.signUp itself). An intentional/validated sign-up failure
// (email already registered, weak password, etc.) already returns a
// normal AuthResult and renders inline inside SignUpForm's own
// `state.error` alert — untouched, and never routed through this
// boundary at all.
export function SignUpErrorState({ onRetry }: SignUpErrorStateProps) {
  return (
    <EmptyState
      icon={<AlertIcon />}
      title="Couldn't load the sign-up page"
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
