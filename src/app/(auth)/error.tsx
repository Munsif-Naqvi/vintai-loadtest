'use client'

import { SignInErrorState } from '@/features/auth/components/sign-in-error-state'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <SignInErrorState onRetry={reset} />
    </main>
  )
}
