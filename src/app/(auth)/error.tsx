'use client'

import { SignInErrorState } from '@/features/auth/components/sign-in-error-state'

// Next.js's own error.tsx route-segment boundary convention, same
// pattern as every other error.tsx in this codebase (e.g.
// checkout/[orderId]/error.tsx). Must be a Client Component per Next.js's
// own requirement. All real presentation lives in SignInErrorState; this
// file only wires the reset callback.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <SignInErrorState onRetry={reset} />
    </main>
  )
}
