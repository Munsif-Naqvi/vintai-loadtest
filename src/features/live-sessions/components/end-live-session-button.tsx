'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { endLiveSession } from '../actions/end-live-session'
import type { CreateLiveSessionResult } from '../types'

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
    CreateLiveSessionResult | null,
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
    </div>
  )
}