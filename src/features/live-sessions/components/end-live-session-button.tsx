'use client'

import { useActionState } from 'react'
import { Button, type buttonVariants } from '@/components/ui/button'
import type { VariantProps } from 'class-variance-authority'
import { endLiveSession } from '../actions/end-live-session'
import type { EndLiveSessionResult } from '../types'

interface EndLiveSessionButtonProps {
  sessionId: string
  // Lets the workspace render a compact icon control; other callers keep
  // the default text button.
  variant?: VariantProps<typeof buttonVariants>['variant']
  size?: VariantProps<typeof buttonVariants>['size']
  label?: React.ReactNode
}

// Callers only render this for Live sessions; the Server Action enforces
// the real rules.
export function EndLiveSessionButton({
  sessionId,
  variant = 'outline',
  size = 'sm',
  label = 'End Live Session',
}: EndLiveSessionButtonProps) {
  const endThisSession = endLiveSession.bind(null, sessionId)

  const [state, formAction, isPending] = useActionState<
    EndLiveSessionResult | null,
    FormData
  >(endThisSession, null)

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <Button type="submit" variant={variant} size={size} disabled={isPending}>
          {isPending ? 'Ending…' : label}
        </Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      )}

      {/* The session is Ended either way; this only reports Cloudflare cleanup. */}
      {state?.success === true && state.cloudflareCleanupWarning && (
        <p role="status" className="text-xs text-amber-600">
          {state.cloudflareCleanupWarning}
        </p>
      )}
    </div>
  )
}