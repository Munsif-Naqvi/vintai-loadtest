import { EmptyState } from "@/components/ui/empty-state"

interface SignInErrorStateProps {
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
// codebase (e.g. CheckoutErrorState, ListingDetailErrorState) — pure
// presentation, no data fetching, no domain logic.
//
// This boundary only ever catches a genuinely UNEXPECTED, uncaught
// exception (e.g. a network-level throw from supabase.auth.signInWithPassword
// itself, before signIn()'s own try/catch even begins, or a render
// crash) — it is NOT where an intentional/validated sign-in failure
// (wrong password, unverified account, etc.) appears. Those already
// return a normal AuthResult and render inline inside SignInForm's own
// `state.error` alert, exactly as before this refinement; this boundary
// never sees them at all, so that distinction is preserved rather than
// collapsed into one generic error screen.
export function SignInErrorState({ onRetry }: SignInErrorStateProps) {
  return (
    <EmptyState
      icon={<AlertIcon />}
      title="Couldn't load the sign-in page"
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
