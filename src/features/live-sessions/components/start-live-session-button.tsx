'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { startLiveSession } from '../actions/start-live-session'
import type { CreateLiveSessionResult } from '../types'

interface StartLiveSessionButtonProps {
  sessionId: string
}

// Mirrors PublishListingButton's bind pattern. UI visibility (whether this
// button is even rendered) is decided by the caller — this component does
// not itself re-check eligibility, since that would be a second,
// UI-layer authorization mechanism. The Server Action is what actually
// enforces every rule regardless of whether this button was shown.
export function StartLiveSessionButton({ sessionId }: StartLiveSessionButtonProps) {
  const startThisSession = startLiveSession.bind(null, sessionId)

  const [state, formAction, isPending] = useActionState<
    CreateLiveSessionResult | null,
    FormData
  >(startThisSession, null)

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <Button type="submit" variant="outline" size="sm" disabled={isPending}>
          {isPending ? 'Starting…' : 'Start'}
        </Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      )}
    </div>
  )
}