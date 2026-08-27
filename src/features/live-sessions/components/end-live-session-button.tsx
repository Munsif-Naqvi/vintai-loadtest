'use client'

import { useActionState } from 'react'
import { Button, type buttonVariants } from '@/components/ui/button'
import type { VariantProps } from 'class-variance-authority'
import { endLiveSession } from '../actions/end-live-session'
import type { EndLiveSessionResult } from '../types'

interface EndLiveSessionButtonProps {
  sessionId: string
  // Added for the Supplier Live Workspace migration (Stage 10), so the
  // workspace can render this as a compact destructive icon control
  // docked over the video, matching the wireframe — every existing
  // caller (the supplier's Live Sessions list) omits these and keeps
  // rendering the exact same outline/sm text button as before this
  // migration. The endLiveSession action/confirmation flow itself is
  // completely unchanged.
  variant?: VariantProps<typeof buttonVariants>['variant']
  size?: VariantProps<typeof buttonVariants>['size']
  label?: React.ReactNode
}

// Mirrors StartLiveSessionButton's bind pattern. UI visibility is decided
// by the caller (only rendered for status === 'Live'); this component
// does not re-check eligibility itself — the Server Action's database
// mutation is the actual enforcement point regardless.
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

      {/* The session IS Ended at this point regardless — this is a
          non-blocking warning about Cloudflare-side cleanup, not an
          error about the ending itself. */}
      {state?.success === true && state.cloudflareCleanupWarning && (
        <p role="status" className="text-xs text-amber-600">
          {state.cloudflareCleanupWarning}
        </p>
      )}
    </div>
  )
}