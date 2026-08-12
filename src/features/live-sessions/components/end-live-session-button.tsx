'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { endLiveSession } from '../actions/end-live-session'
import type { EndLiveSessionResult } from '../types'

interface EndLiveSessionButtonProps {
  sessionId: string
}

// Mirrors StartLiveSessionButton's bind pattern. UI visibility is decided
// by the caller (only rendered for status === 'Live'); this component
// does not re-check eligibility itself — the Server Action's database
// mutation is the actual enforcement point regardless.
export function EndLiveSessionButton({ sessionId }: EndLiveSessionButtonProps) {
  const endThisSession = endLiveSession.bind(null, sessionId)

  const [state, formAction, isPending] = useActionState<
    EndLiveSessionResult | null,
    FormData
  >(endThisSession, null)

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <Button type="submit" variant="outline" size="sm" disabled={isPending}>
          {isPending ? 'Ending…' : 'End Live Session'}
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